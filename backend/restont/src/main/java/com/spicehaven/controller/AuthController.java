package com.spicehaven.controller;

import com.spicehaven.dto.Dto.*;
import com.spicehaven.service.AuthService;
import com.spicehaven.service.DeliveryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AuthController {
    private final AuthService auth;
    private final DeliveryService deliveries;

    @PostMapping("/admin/auth/login")
    public TokenResponse login(@Valid @RequestBody LoginRequest req) {
        return auth.login(req);
    }

    @PostMapping("/customer/register")
    public TokenResponse registerCustomer(@Valid @RequestBody CustomerRegistrationRequest req) {
        return auth.register(req);
    }

    @PostMapping("/customer/login")
    public TokenResponse loginCustomer(@Valid @RequestBody LoginRequest req) {
        return auth.loginCustomer(req);
    }

    @PostMapping("/delivery/register")
    public ResponseEntity<DeliveryCourierResponse> registerDelivery(
            @Valid @RequestBody DeliveryCourierRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(deliveries.registerCourier(request));
    }

    @PostMapping("/delivery/auth/login")
    public TokenResponse loginDelivery(@Valid @RequestBody LoginRequest req) {
        return deliveries.loginToken(req.email(), req.password());
    }
}
