package com.suma.common;

import com.suma.config.SumaProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

@Service
public class LinkedDataDeletionService {
    private static final Logger log = LoggerFactory.getLogger(LinkedDataDeletionService.class);

    private final JdbcTemplate jdbc;
    private final Path uploadsRoot;

    public LinkedDataDeletionService(JdbcTemplate jdbc, SumaProperties properties) {
        this.jdbc = jdbc;
        this.uploadsRoot = Path.of(properties.uploadsDir()).toAbsolutePath().normalize();
    }

    @Transactional
    public int deleteProjectLinkedData(UUID projectId) {
        int tickets = deleteTicketsForProject(projectId);
        deleteProjectAttendance(projectId);
        return tickets;
    }

    @Transactional
    public int deleteTicketsForClient(UUID clientId) {
        List<UUID> ticketIds = jdbc.queryForList("select id from tickets where client_id = ?", UUID.class, clientId);
        deleteTicketRows(ticketIds, "client_id", clientId);
        return ticketIds.size();
    }

    private int deleteTicketsForProject(UUID projectId) {
        List<UUID> ticketIds = jdbc.queryForList("select id from tickets where project_id = ?", UUID.class, projectId);
        deleteTicketRows(ticketIds, "project_id", projectId);
        return ticketIds.size();
    }

    private void deleteTicketRows(List<UUID> ticketIds, String ownerColumn, UUID ownerId) {
        if (ticketIds.isEmpty()) return;
        scheduleAttachmentCleanup(ticketIds);
        jdbc.update("delete from kb_article_usage where ticket_id in (select id from tickets where " + ownerColumn + " = ?)", ownerId);
        jdbc.update("delete from tickets where " + ownerColumn + " = ?", ownerId);
    }

    private void deleteProjectAttendance(UUID projectId) {
        jdbc.update("""
                delete from attendance_corrections
                where (target_type = 'SESSION' and target_id in
                       (select id from attendance_sessions where project_id = ?))
                   or (target_type = 'BREAK' and target_id in
                       (select id from break_records where project_id = ? or session_id in
                        (select id from attendance_sessions where project_id = ?)))
                   or (target_type = 'IDLE' and target_id in
                       (select id from idle_events where session_id in
                        (select id from attendance_sessions where project_id = ?)
                        or linked_break_id in
                        (select id from break_records where project_id = ? or session_id in
                         (select id from attendance_sessions where project_id = ?))))
                """, projectId, projectId, projectId, projectId, projectId, projectId);
        jdbc.update("delete from attendance_events where session_id in (select id from attendance_sessions where project_id = ?)", projectId);
        jdbc.update("""
                delete from idle_events
                where session_id in (select id from attendance_sessions where project_id = ?)
                   or linked_break_id in (select id from break_records where project_id = ? or session_id in
                                          (select id from attendance_sessions where project_id = ?))
                """, projectId, projectId, projectId);
        jdbc.update("delete from break_records where project_id = ? or session_id in (select id from attendance_sessions where project_id = ?)",
                projectId, projectId);
        jdbc.update("delete from attendance_sessions where project_id = ?", projectId);
        jdbc.update("delete from attendance_daily_summary where project_id = ?", projectId);
        jdbc.update("delete from attendance_monthly_summary where project_id = ?", projectId);
    }

    private void scheduleAttachmentCleanup(List<UUID> ticketIds) {
        if (!TransactionSynchronizationManager.isSynchronizationActive())
            throw new IllegalStateException("Ticket attachment cleanup requires an active transaction");
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                ticketIds.forEach(LinkedDataDeletionService.this::deleteTicketFiles);
            }
        });
    }

    private void deleteTicketFiles(UUID ticketId) {
        Path directory = uploadsRoot.resolve(ticketId.toString()).normalize();
        if (!directory.startsWith(uploadsRoot)) {
            log.error("Refusing to delete ticket files outside uploads directory for ticket {}", ticketId);
            return;
        }
        if (!Files.exists(directory)) return;
        try (Stream<Path> paths = Files.walk(directory)) {
            paths.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException e) {
                    log.error("Could not remove ticket attachment path {} after ticket deletion", path, e);
                }
            });
        } catch (IOException e) {
            log.error("Could not enumerate ticket attachment files for deleted ticket {}", ticketId, e);
        }
    }
}
