package com.suma.auth;

import com.suma.security.AuthUser;
import com.suma.security.CurrentUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/auth/mfa")
@Tag(name = "Authentication")
public class MfaController {
    private final MfaService mfa;
    private final AuthService auth;

    public MfaController(MfaService mfa, AuthService auth) {
        this.mfa = mfa;
        this.auth = auth;
    }

    @GetMapping("/status")
    public AuthDtos.MfaStatusResponse status() {
        return mfa.status(CurrentUser.get().id());
    }

    @PostMapping("/setup")
    public AuthDtos.MfaSetupResponse setup(@Valid @RequestBody AuthDtos.MfaSetupRequest request) {
        return mfa.startSetup(CurrentUser.get().id(), request.currentPassword());
    }

    @PostMapping("/confirm")
    @Transactional
    public AuthDtos.RecoveryCodesResponse confirm(@Valid @RequestBody AuthDtos.MfaCodeRequest request) {
        AuthUser user = CurrentUser.get();
        List<String> codes = mfa.confirmSetup(user.id(), request.code());
        auth.endOtherSessions(user.id(), user.sessionId(), "MFA enabled", user.id());
        return new AuthDtos.RecoveryCodesResponse(codes);
    }

    @PostMapping("/disable")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void disable(@Valid @RequestBody AuthDtos.MfaVerifyRequest request) {
        AuthUser user = CurrentUser.get();
        mfa.disable(user.id(), request.currentPassword(), request.code());
        auth.endOtherSessions(user.id(), user.sessionId(), "MFA disabled", user.id());
    }

    @PostMapping("/recovery-codes")
    public AuthDtos.RecoveryCodesResponse regenerateRecoveryCodes(@Valid @RequestBody AuthDtos.MfaVerifyRequest request) {
        return new AuthDtos.RecoveryCodesResponse(
                mfa.regenerateRecoveryCodes(CurrentUser.get().id(), request.currentPassword(), request.code()));
    }
}
