package com.suma.auth;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class TotpTest {
    @Test
    void matchesRfc6238Sha1SixDigitVector() {
        String secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
        Instant time = Instant.ofEpochSecond(59);

        assertThat(Totp.code(secret, time)).isEqualTo("287082");
        assertThat(Totp.verify(secret, "287082", time)).isTrue();
        assertThat(Totp.verify(secret, "287082", time.plusSeconds(30))).isTrue();
        assertThat(Totp.verify(secret, "287083", time)).isFalse();
    }

    @Test
    void generatesGoogleAuthenticatorCompatibleSecretsAndProvisioningUri() {
        String secret = Totp.newSecret();

        assertThat(secret).hasSize(32).matches("[A-Z2-7]+");
        assertThat(Totp.provisioningUri(secret, "user@example.com"))
                .startsWith("otpauth://totp/SUMA%3Auser%40example.com?")
                .contains("secret=" + secret)
                .contains("issuer=SUMA")
                .contains("digits=6&period=30");
    }
}
