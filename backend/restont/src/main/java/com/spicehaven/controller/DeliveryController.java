package com.spicehaven.controller;

import com.spicehaven.dto.Dto.*;
import com.spicehaven.service.DeliveryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api/delivery")
@RequiredArgsConstructor
public class DeliveryController {
    private final DeliveryService deliveries;

    @GetMapping("/profile")
    public DeliveryCourierResponse profile(Principal principal) {
        return deliveries.profile(principal.getName());
    }

    @PutMapping("/profile")
    public DeliveryProfileUpdateResponse updateProfile(Principal principal,
            @Valid @RequestBody DeliveryCourierProfileUpdate request) {
        return deliveries.updateProfile(principal.getName(), request);
    }

    @PatchMapping("/availability")
    public DeliveryCourierResponse availability(Principal principal,
            @Valid @RequestBody DeliveryAvailabilityRequest request) {
        return deliveries.setAvailability(principal.getName(), request.available());
    }

    @GetMapping("/assignments/assigned")
    public List<DeliveryAssignmentResponse> assigned(Principal principal) {
        return deliveries.assigned(principal.getName());
    }

    @GetMapping("/assignments/active")
    public List<DeliveryAssignmentResponse> active(Principal principal) {
        return deliveries.active(principal.getName());
    }

    @GetMapping("/assignments/history")
    public List<DeliveryAssignmentResponse> history(Principal principal) {
        return deliveries.history(principal.getName());
    }

    @PatchMapping("/assignments/{id}/accept")
    public DeliveryAssignmentResponse accept(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "accept");
    }

    @PatchMapping("/assignments/{id}/reject")
    public DeliveryAssignmentResponse reject(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "reject");
    }

    @PatchMapping("/assignments/{id}/pickup")
    public DeliveryAssignmentResponse pickup(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "pickup");
    }

    @PatchMapping("/assignments/{id}/out-for-delivery")
    public DeliveryAssignmentResponse outForDelivery(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "out-for-delivery");
    }

    @PatchMapping("/assignments/{id}/arrived")
    public DeliveryAssignmentResponse arrived(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "arrived");
    }

    @PatchMapping("/assignments/{id}/failed")
    public DeliveryAssignmentResponse failed(Principal principal, @PathVariable Long id,
            @Valid @RequestBody(required = false) DeliveryFailureRequest request) {
        return deliveries.transition(principal.getName(), id, "failed", request == null ? null : request.reason());
    }

    @PatchMapping("/assignments/{id}/delivered")
    public DeliveryAssignmentResponse delivered(Principal principal, @PathVariable Long id) {
        return deliveries.transition(principal.getName(), id, "delivered");
    }

    @PutMapping("/assignments/{id}/location")
    public DeliveryAssignmentResponse location(Principal principal, @PathVariable Long id,
            @Valid @RequestBody DeliveryLocationRequest request) {
        return deliveries.updateLocation(principal.getName(), id, request);
    }
}
