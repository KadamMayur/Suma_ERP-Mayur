package com.suma.auth;

import com.suma.audit.AuditService;
import com.suma.common.ApiException;
import com.suma.integration.CredentialCipher;
import com.suma.user.User;
import com.suma.user.UserRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class MfaService {
    private static final int RECOVERY_CODE_COUNT = 10;

    private final UserRepository users;
    private final CredentialCipher cipher;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final Clock clock;

    public MfaService(UserRepository users, CredentialCipher cipher, PasswordEncoder passwordEncoder,
                      JdbcTemplate jdbc, AuditService audit, Clock clock) {
        this.users = users;
        this.cipher = cipher;
        this.passwordEncoder = passwordEncoder;
        this.jdbc = jdbc;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AuthDtos.MfaStatusResponse status(UUID userId) {
        User user = requireUser(userId);
        return new AuthDtos.MfaStatusResponse(user.isMfaEnabled(), user.getMfaPendingSecretEncrypted() != null);
    }

    @Transactional
    public AuthDtos.MfaSetupResponse startSetup(UUID userId, String currentPassword) {
        User user = requireUser(userId);
        requirePassword(user, currentPassword);
        if (user.isMfaEnabled()) throw ApiException.badRequest("Authenticator is already enabled");
        String secret = Totp.newSecret();
        user.setMfaPendingSecretEncrypted(cipher.encrypt(secret));
        return new AuthDtos.MfaSetupResponse(secret, Totp.provisioningUri(secret, user.getEmail()));
    }

    @Transactional
    public List<String> confirmSetup(UUID userId, String code) {
        User user = requireUser(userId);
        String pending = user.getMfaPendingSecretEncrypted();
        if (pending == null) throw ApiException.badRequest("Start authenticator setup first");
        String secret = cipher.decrypt(pending);
        if (!Totp.verify(secret, code, clock.instant())) throw ApiException.badRequest("Authenticator code is invalid");
        user.setMfaSecretEncrypted(cipher.encrypt(secret));
        user.setMfaPendingSecretEncrypted(null);
        user.setMfaEnabled(true);
        List<String> codes = replaceRecoveryCodes(user);
        audit.log("MFA_ENABLED", "User", userId, "Authenticator-based MFA enabled");
        return codes;
    }

    @Transactional
    public void disable(UUID userId, String currentPassword, String code) {
        User user = requireUser(userId);
        requirePassword(user, currentPassword);
        requireEnabledAndValidTotp(user, code);
        user.setMfaEnabled(false);
        user.setMfaSecretEncrypted(null);
        user.setMfaPendingSecretEncrypted(null);
        jdbc.update("delete from user_mfa_recovery_codes where user_id = ?", userId);
        audit.log("MFA_DISABLED", "User", userId, "Authenticator-based MFA disabled");
    }

    @Transactional
    public List<String> regenerateRecoveryCodes(UUID userId, String currentPassword, String code) {
        User user = requireUser(userId);
        requirePassword(user, currentPassword);
        requireEnabledAndValidTotp(user, code);
        List<String> codes = replaceRecoveryCodes(user);
        audit.log("MFA_RECOVERY_CODES_REGENERATED", "User", userId, "MFA recovery codes replaced");
        return codes;
    }

    @Transactional
    public boolean verifyLoginCode(User user, String code) {
        if (!user.isMfaEnabled() || user.getMfaSecretEncrypted() == null || code == null) return false;
        String secret = cipher.decrypt(user.getMfaSecretEncrypted());
        if (Totp.verify(secret, code.trim(), clock.instant())) return true;
        String normalized = normalizeRecoveryCode(code);
        if (normalized == null) return false;
        int deleted = jdbc.update("delete from user_mfa_recovery_codes where user_id = ? and code_hash = ?",
                user.getId(), hash(normalized));
        if (deleted == 1) {
            audit.log("MFA_RECOVERY_CODE_USED", "User", user.getId(), "A one-time MFA recovery code was used");
            return true;
        }
        return false;
    }

    private void requireEnabledAndValidTotp(User user, String code) {
        if (!user.isMfaEnabled() || user.getMfaSecretEncrypted() == null) {
            throw ApiException.badRequest("Authenticator is not enabled");
        }
        if (!Totp.verify(cipher.decrypt(user.getMfaSecretEncrypted()), code, clock.instant())) {
            throw ApiException.badRequest("Authenticator code is invalid");
        }
    }

    private void requirePassword(User user, String currentPassword) {
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("Current password is incorrect");
        }
    }

    private List<String> replaceRecoveryCodes(User user) {
        jdbc.update("delete from user_mfa_recovery_codes where user_id = ?", user.getId());
        List<String> codes = new ArrayList<>(RECOVERY_CODE_COUNT);
        for (int i = 0; i < RECOVERY_CODE_COUNT; i++) codes.add(Totp.newRecoveryCode());
        jdbc.batchUpdate("insert into user_mfa_recovery_codes (user_id, code_hash) values (?, ?)",
                codes, codes.size(), (ps, code) -> {
                    ps.setObject(1, user.getId());
                    ps.setString(2, hash(normalizeRecoveryCode(code)));
                });
        return codes;
    }

    private User requireUser(UUID userId) {
        return users.findById(userId).orElseThrow(() -> ApiException.notFound("User"));
    }

    private static String normalizeRecoveryCode(String code) {
        String normalized = code.trim().replace("-", "").replace(" ", "").toUpperCase(Locale.ROOT);
        return normalized.matches("[A-Z2-7]{16}") ? normalized : null;
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII)));
        } catch (Exception e) {
            throw new IllegalStateException("Could not hash MFA recovery code", e);
        }
    }
}
