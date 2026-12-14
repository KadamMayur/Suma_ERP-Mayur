package com.suma.auth;

import com.suma.support.IntegrationTest;
import com.suma.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class MfaSecurityIT extends IntegrationTest {
    @Test
    void enrollmentRequiresPasswordAndMfaIsRequiredForLoginWithOneTimeRecoveryCodes() throws Exception {
        User user = createUser("L1");
        Session session = login(user.getUsername());

        mvc.perform(auth(post("/api/v1/auth/mfa/setup"), session).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"wrong-password\"}"))
                .andExpect(status().isBadRequest());

        var setupResult = mvc.perform(auth(post("/api/v1/auth/mfa/setup"), session).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.otpauthUri").value(org.hamcrest.Matchers.startsWith("otpauth://totp/")))
                .andReturn();
        String secret = json(setupResult).get("secret").asText();
        String encryptedPendingSecret = jdbc.queryForObject(
                "select mfa_pending_secret_encrypted from users where id = ?", String.class, user.getId());
        assertThat(encryptedPendingSecret).isNotEqualTo(secret);

        String invalidCode = "000000";
        while (Totp.verify(secret, invalidCode, clock.instant())) {
            invalidCode = String.format("%06d", (Integer.parseInt(invalidCode) + 1) % 1_000_000);
        }
        mvc.perform(auth(post("/api/v1/auth/mfa/confirm"), session).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + invalidCode + "\"}"))
                .andExpect(status().isBadRequest());

        String code = Totp.code(secret, clock.instant());
        var enabledResult = mvc.perform(auth(post("/api/v1/auth/mfa/confirm"), session).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        var recoveryCodes = json(enabledResult).get("recoveryCodes");
        assertThat(recoveryCodes).hasSize(10);
        assertThat(jdbc.queryForObject("select count(*) from user_mfa_recovery_codes where user_id = ?", Integer.class, user.getId()))
                .isEqualTo(10);

        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("MFA_REQUIRED"));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"" + PASSWORD + "\",\"mfaCode\":\"not-a-code\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_MFA_CODE"));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"" + PASSWORD + "\",\"mfaCode\":\"" + code + "\"}"))
                .andExpect(status().isOk());

        String recoveryCode = recoveryCodes.get(0).asText();
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"" + PASSWORD + "\",\"mfaCode\":\"" + recoveryCode + "\"}"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + user.getUsername() + "\",\"password\":\"" + PASSWORD + "\",\"mfaCode\":\"" + recoveryCode + "\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_MFA_CODE"));
        assertThat(jdbc.queryForObject("select count(*) from user_mfa_recovery_codes where user_id = ?", Integer.class, user.getId()))
                .isEqualTo(9);

        mvc.perform(auth(post("/api/v1/auth/mfa/disable"), session).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"" + PASSWORD + "\",\"code\":\"" + code + "\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(auth(get("/api/v1/auth/mfa/status"), session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));
        assertThat(jdbc.queryForObject("select count(*) from user_mfa_recovery_codes where user_id = ?", Integer.class, user.getId()))
                .isZero();
    }
}
