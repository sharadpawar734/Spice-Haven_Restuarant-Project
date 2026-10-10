package com.spicehaven.service;

import com.spicehaven.dto.Dto.*;
import com.spicehaven.entity.CustomerOrder;
import com.spicehaven.entity.DeliveryAssignment;
import com.spicehaven.entity.DeliveryCourier;
import com.spicehaven.entity.Enums.DeliveryStatus;
import com.spicehaven.entity.Enums.OrderStatus;
import com.spicehaven.exception.ApiExceptions;
import com.spicehaven.repository.DeliveryAssignmentRepository;
import com.spicehaven.repository.DeliveryCourierRepository;
import com.spicehaven.repository.OrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class DeliveryService {
    private final DeliveryCourierRepository couriers;
    private final DeliveryAssignmentRepository assignments;
    private final OrderRepository orders;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwt;

    @Transactional
    public DeliveryCourierResponse createCourier(DeliveryCourierRequest request) {
        return saveCourier(request, true);
    }

    @Transactional
    public DeliveryCourierResponse registerCourier(DeliveryCourierRequest request) {
        return saveCourier(request, true);
    }

    private DeliveryCourierResponse saveCourier(DeliveryCourierRequest request, boolean active) {
        String email = normalize(request.email());
        if (couriers.findByEmailIgnoreCase(email).isPresent())
            throw new ApiExceptions.Conflict("A delivery account with this email already exists");
        DeliveryCourier courier = new DeliveryCourier();
        courier.setFullName(request.fullName().trim());
        courier.setEmail(email);
        courier.setPhone(request.phone().trim());
        courier.setPasswordHash(passwordEncoder.encode(request.password()));
        courier.setActive(active);
        courier.setAvailable(active);
        if (request.profilePhotoUrl() != null) courier.setProfilePhotoUrl(blankToNull(request.profilePhotoUrl()));
        if (request.vehicleType() != null) courier.setVehicleType(blankToNull(request.vehicleType()));
        if (request.vehicleNumber() != null) courier.setVehicleNumber(blankToNull(request.vehicleNumber()));
        return DeliveryCourierResponse.from(couriers.save(courier));
    }

    @Transactional(readOnly = true)
    public List<DeliveryCourierResponse> listCouriers(boolean availableOnly) {
        List<DeliveryCourier> result = availableOnly
                ? couriers.findByActiveTrueAndAvailableTrueOrderByFullNameAsc()
                : couriers.findAllByOrderByCreatedAtDesc();
        return result.stream().map(DeliveryCourierResponse::from).toList();
    }

    @Transactional
    public DeliveryCourierResponse setCourierActive(Long id, boolean active) {
        DeliveryCourier courier = courierById(id);
        courier.setActive(active);
        if (!active) {
            courier.setAvailable(false);
        } else {
            boolean hasActiveAssignment = assignments.findByCourier_EmailAndStatusInOrderByAssignedAtDesc(
                    courier.getEmail(), List.of(DeliveryStatus.ASSIGNED, DeliveryStatus.ACCEPTED,
                            DeliveryStatus.PICKED_UP, DeliveryStatus.OUT_FOR_DELIVERY,
                            DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION)).stream().findAny().isPresent();
            courier.setAvailable(!hasActiveAssignment);
        }
        return DeliveryCourierResponse.from(couriers.save(courier));
    }

    @Transactional
    public DeliveryCourierResponse updateCourier(Long id, DeliveryCourierProfileUpdate request) {
        DeliveryCourier courier = courierById(id);
        String email = normalize(request.email());
        couriers.findByEmailIgnoreCase(email).filter(other -> !other.getCourierId().equals(id))
                .ifPresent(other -> { throw new ApiExceptions.Conflict("Email is already in use"); });
        courier.setFullName(request.fullName().trim());
        courier.setEmail(email);
        courier.setPhone(request.phone().trim());
        updateCourierDetails(courier, request);
        return DeliveryCourierResponse.from(couriers.save(courier));
    }

    @Transactional
    public DeliveryAssignmentResponse assign(Long orderId, Long courierId) {
        CustomerOrder order = orders.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ApiExceptions.NotFound("Order not found"));
        if (order.getDeliveryAddress() == null || order.getDeliveryAddress().isBlank()) {
            throw new ApiExceptions.Conflict("Order does not have a delivery address");
        }
        if (order.getOrderStatus() == OrderStatus.CANCELLED) {
            throw new ApiExceptions.Conflict("A cancelled order cannot be assigned for delivery");
        }
        if (!"CASH_ON_DELIVERY".equals(order.getPaymentMethod())
                && !("RAZORPAY_UPI".equals(order.getPaymentMethod()) && "PAID".equals(order.getPaymentStatus()))) {
            throw new ApiExceptions.Conflict("Order payment must be cash on delivery or confirmed online payment");
        }
        DeliveryCourier courier = couriers.findByIdForUpdate(courierId)
                .orElseThrow(() -> new ApiExceptions.NotFound("Delivery courier not found"));
        if (!courier.isActive()) throw new ApiExceptions.Conflict("Delivery account is inactive");
        if (!courier.isAvailable()) throw new ApiExceptions.Conflict("Delivery courier is not available");

        DeliveryAssignment assignment = assignments.findByOrder_OrderId(orderId).orElseGet(DeliveryAssignment::new);
        if (assignment.getStatus() == DeliveryStatus.DELIVERED || assignment.getStatus() == DeliveryStatus.CANCELLED) {
            throw new ApiExceptions.Conflict("A completed or cancelled order cannot be reassigned");
        }
        if (assignment.getCourier() != null && assignment.getCourier().isActive()
                && isActive(assignment.getStatus())
                && assignment.getCourier().getCourierId().equals(courierId))
            throw new ApiExceptions.Conflict("Order already has an active delivery assignment");
        DeliveryCourier previousCourier = assignment.getCourier();
        if (previousCourier != null && previousCourier.isActive() && !previousCourier.getCourierId().equals(courierId)
                && isActive(assignment.getStatus())) {
            previousCourier.setAvailable(true);
            couriers.save(previousCourier);
        }
        assignment.setOrder(order);
        assignment.setCourier(courier);
        assignment.setStatus(DeliveryStatus.ASSIGNED);
        assignment.setAssignedAt(LocalDateTime.now());
        assignment.setAcceptedAt(null);
        assignment.setRejectedAt(null);
        assignment.setRejectedByCourier(null);
        assignment.setPickedUpAt(null);
        assignment.setOutForDeliveryAt(null);
        assignment.setArrivedAt(null);
        assignment.setDeliveredAt(null);
        assignment.setFailedAt(null);
        assignment.setCancelledAt(null);
        assignment.setFailureReason(null);
        clearLocation(assignment);
        courier.setAvailable(false);
        couriers.save(courier);
        return DeliveryAssignmentResponse.from(assignments.save(assignment));
    }

    @Transactional(readOnly = true)
    public List<OrderResponse> unassignedQueue() {
        return orders.findDeliveryQueue(OrderStatus.CANCELLED,
                List.of(DeliveryStatus.REJECTED, DeliveryStatus.DELIVERY_FAILED)).stream()
                .map(order -> OrderResponse.from(order, null)).toList();
    }

    @Transactional(readOnly = true)
    public List<DeliveryAssignmentResponse> allAssignments() {
        return assignments.findAllByOrderByAssignedAtDesc().stream()
                .map(DeliveryAssignmentResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public DeliveryAssignmentResponse assignmentForOrder(Long orderId) {
        return DeliveryAssignmentResponse.from(assignments.findByOrder_OrderId(orderId)
                .orElseThrow(() -> new ApiExceptions.NotFound("Delivery assignment not found")));
    }

    @Transactional(readOnly = true)
    public DeliveryCourierResponse login(String email, String password) {
        DeliveryCourier courier = couriers.findByEmailIgnoreCase(normalize(email))
                .filter(c -> c.isActive() && passwordEncoder.matches(password, c.getPasswordHash()))
                .orElseThrow(() -> new ApiExceptions.Unauthorized("Invalid email or password"));
        return DeliveryCourierResponse.from(courier);
    }

    public TokenResponse loginToken(String email, String password) {
        DeliveryCourierResponse profile = login(email, password);
        return new TokenResponse(jwt.generate(profile.email(), "DELIVERY"), jwt.expiryMinutes(), profile.fullName(),
                profile.id(), profile.email(), profile.phone(), "DELIVERY");
    }

    @Transactional(readOnly = true)
    public DeliveryCourierResponse profile(String email) {
        return DeliveryCourierResponse.from(activeCourier(email));
    }

    @Transactional
    public DeliveryProfileUpdateResponse updateProfile(String email, DeliveryCourierProfileUpdate request) {
        DeliveryCourier courier = activeCourier(email);
        String updatedEmail = normalize(request.email());
        couriers.findByEmailIgnoreCase(updatedEmail).filter(other -> !other.getCourierId().equals(courier.getCourierId()))
                .ifPresent(other -> { throw new ApiExceptions.Conflict("Email is already in use"); });
        courier.setFullName(request.fullName().trim());
        courier.setEmail(updatedEmail);
        courier.setPhone(request.phone().trim());
        updateCourierDetails(courier, request);
        DeliveryCourier saved = couriers.save(courier);
        DeliveryCourierResponse profile = DeliveryCourierResponse.from(saved);
        TokenResponse session = new TokenResponse(jwt.generate(profile.email(), "DELIVERY"), jwt.expiryMinutes(),
                profile.fullName(), profile.id(), profile.email(), profile.phone(), "DELIVERY");
        return new DeliveryProfileUpdateResponse(profile, session);
    }

    @Transactional
    public DeliveryCourierResponse setAvailability(String email, boolean available) {
        DeliveryCourier courier = activeCourier(email);
        if (available && assignments.findByCourier_EmailAndStatusInOrderByAssignedAtDesc(email,
                List.of(DeliveryStatus.ASSIGNED, DeliveryStatus.ACCEPTED, DeliveryStatus.PICKED_UP,
                        DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION))
                .stream().findAny().isPresent())
            throw new ApiExceptions.Conflict("Cannot become available while a delivery is active");
        courier.setAvailable(available);
        return DeliveryCourierResponse.from(couriers.save(courier));
    }

    @Transactional(readOnly = true)
    public List<DeliveryAssignmentResponse> assigned(String email) {
        return assignments.findByCourier_EmailAndStatusInOrderByAssignedAtDesc(email,
                List.of(DeliveryStatus.ASSIGNED)).stream().map(DeliveryAssignmentResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<DeliveryAssignmentResponse> active(String email) {
        return assignments.findByCourier_EmailAndStatusInOrderByAssignedAtDesc(email,
                List.of(DeliveryStatus.ACCEPTED, DeliveryStatus.PICKED_UP, DeliveryStatus.OUT_FOR_DELIVERY,
                        DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION))
                .stream().map(DeliveryAssignmentResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<DeliveryAssignmentResponse> history(String email) {
        List<DeliveryAssignment> history = new java.util.ArrayList<>(assignments
                .findByCourier_EmailAndStatusInOrderByAssignedAtDesc(email, List.of(
                        DeliveryStatus.DELIVERED, DeliveryStatus.DELIVERY_FAILED, DeliveryStatus.CANCELLED)));
        history.addAll(assignments.findByRejectedByCourier_EmailAndStatusOrderByRejectedAtDesc(
                email, DeliveryStatus.REJECTED));
        return history.stream().map(DeliveryAssignmentResponse::from).sorted((a, b) -> {
            LocalDateTime first = historyTimestamp(a);
            LocalDateTime second = historyTimestamp(b);
            return second.compareTo(first);
        }).toList();
    }

    @Transactional
    public DeliveryAssignmentResponse transition(String email, Long assignmentId, String action) {
        return transition(email, assignmentId, action, null);
    }

    @Transactional
    public DeliveryAssignmentResponse transition(String email, Long assignmentId, String action, String reason) {
        DeliveryCourier courier = activeCourier(email);
        DeliveryAssignment assignment = assignmentForCourier(courier, assignmentId);
        LocalDateTime now = LocalDateTime.now();
        switch (action.toLowerCase()) {
            case "accept" -> {
                requireStatus(assignment, DeliveryStatus.ASSIGNED);
                assignment.setStatus(DeliveryStatus.ACCEPTED);
                assignment.setAcceptedAt(now);
            }
            case "reject" -> {
                requireStatus(assignment, DeliveryStatus.ASSIGNED);
                assignment.setStatus(DeliveryStatus.REJECTED);
                assignment.setRejectedAt(now);
                assignment.setRejectedByCourier(courier);
                assignment.setCourier(null);
                courier.setAvailable(true);
                couriers.save(courier);
            }
            case "pickup" -> {
                requireStatus(assignment, DeliveryStatus.ACCEPTED);
                assignment.setStatus(DeliveryStatus.PICKED_UP);
                assignment.setPickedUpAt(now);
            }
            case "out-for-delivery" -> {
                requireStatus(assignment, DeliveryStatus.PICKED_UP);
                assignment.setStatus(DeliveryStatus.OUT_FOR_DELIVERY);
                assignment.setOutForDeliveryAt(now);
            }
            case "arrived" -> {
                requireStatus(assignment, DeliveryStatus.OUT_FOR_DELIVERY);
                assignment.setStatus(DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION);
                assignment.setArrivedAt(now);
            }
            case "delivered" -> {
                requireStatus(assignment, DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION);
                assignment.setStatus(DeliveryStatus.DELIVERED);
                assignment.setDeliveredAt(now);
                courier.setAvailable(true);
                couriers.save(courier);
            }
            case "failed" -> {
                if (!List.of(DeliveryStatus.ACCEPTED, DeliveryStatus.PICKED_UP, DeliveryStatus.OUT_FOR_DELIVERY,
                        DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION).contains(assignment.getStatus()))
                    throw new ApiExceptions.Conflict("Delivery must be accepted before it can be marked failed");
                assignment.setStatus(DeliveryStatus.DELIVERY_FAILED);
                assignment.setFailedAt(now);
                assignment.setFailureReason(blankToNull(reason));
                courier.setAvailable(true);
                couriers.save(courier);
            }
            default -> throw new ApiExceptions.BadRequest("Unknown delivery action");
        }
        return DeliveryAssignmentResponse.from(assignments.save(assignment));
    }

    @Transactional
    public void cancelForOrder(Long orderId) {
        DeliveryAssignment assignment = assignments.findByOrder_OrderId(orderId).orElse(null);
        if (assignment == null || assignment.getStatus() == DeliveryStatus.CANCELLED) return;
        if (assignment.getStatus() == DeliveryStatus.DELIVERED)
            throw new ApiExceptions.Conflict("A delivered parcel cannot be cancelled");
        DeliveryCourier courier = assignment.getCourier();
        if (courier != null && courier.isActive()) {
            courier.setAvailable(true);
            couriers.save(courier);
        }
        assignment.setStatus(DeliveryStatus.CANCELLED);
        assignment.setCancelledAt(LocalDateTime.now());
        assignment.setFailureReason("Order cancelled by administrator");
        assignments.save(assignment);
    }

    @Transactional
    public DeliveryAssignmentResponse updateLocation(String email, Long assignmentId, DeliveryLocationRequest request) {
        DeliveryCourier courier = activeCourier(email);
        DeliveryAssignment assignment = assignmentForCourier(courier, assignmentId);
        if (!isActive(assignment.getStatus())) throw new ApiExceptions.Conflict("Delivery is not active");
        assignment.setLatitude(java.math.BigDecimal.valueOf(request.latitude()));
        assignment.setLongitude(java.math.BigDecimal.valueOf(request.longitude()));
        assignment.setAccuracyMeters(request.accuracyMeters() == null ? null
                : java.math.BigDecimal.valueOf(request.accuracyMeters()));
        assignment.setLocationUpdatedAt(LocalDateTime.now());
        return DeliveryAssignmentResponse.from(assignments.save(assignment));
    }

    @Transactional(readOnly = true)
    public DeliveryTrackingResponse track(Long orderId, String email, boolean admin) {
        CustomerOrder order = orders.findById(orderId)
                .orElseThrow(() -> new ApiExceptions.NotFound("Order not found"));
        DeliveryAssignment assignment = assignments.findByOrder_OrderId(orderId).orElse(null);
        boolean ownsOrder = order.getCustomer() != null && order.getCustomer().getEmail().equalsIgnoreCase(email);
        boolean assignedCourier = assignment != null && assignment.getCourier() != null
                && assignment.getCourier().getEmail().equalsIgnoreCase(email);
        if (!admin && !ownsOrder && !assignedCourier)
            throw new ApiExceptions.NotFound("Order not found");
        DeliveryPersonInfo courierInfo = assignment == null || assignment.getCourier() == null ? null
                : new DeliveryPersonInfo(assignment.getCourier().getFullName(), assignment.getCourier().getPhone(),
                        assignment.getCourier().getProfilePhotoUrl(), assignment.getCourier().getVehicleType(),
                        assignment.getCourier().getVehicleNumber());
        return new DeliveryTrackingResponse(orderId, assignment == null ? null : assignment.getStatus().name(),
                order.getOrderStatus().name(),
                order.getCustomerName(), order.getDeliveryAddress(), order.getTotalAmount(), order.getPaymentMethod(),
                order.getPaymentStatus(),
                courierInfo, assignment == null ? null : coordinate(assignment.getLatitude()),
                assignment == null ? null : coordinate(assignment.getLongitude()),
                assignment == null ? null : coordinate(assignment.getAccuracyMeters()),
                assignment == null ? null : assignment.getLocationUpdatedAt(),
                coordinate(order.getDeliveryLatitude()), coordinate(order.getDeliveryLongitude()),
                assignment == null ? null : assignment.getAssignedAt(),
                assignment == null ? null : assignment.getAcceptedAt(),
                assignment == null ? null : assignment.getPickedUpAt(),
                assignment == null ? null : assignment.getOutForDeliveryAt(),
                assignment == null ? null : assignment.getArrivedAt(),
                assignment == null ? null : assignment.getDeliveredAt(),
                assignment == null ? null : assignment.getFailedAt(),
                assignment == null ? null : assignment.getCancelledAt(),
                assignment == null ? null : assignment.getFailureReason());
    }

    private DeliveryAssignment assignmentForCourier(DeliveryCourier courier, Long assignmentId) {
        DeliveryAssignment assignment = assignments.findById(assignmentId)
                .orElseThrow(() -> new ApiExceptions.NotFound("Delivery assignment not found"));
        if (assignment.getCourier() == null || !assignment.getCourier().getCourierId().equals(courier.getCourierId()))
            throw new ApiExceptions.NotFound("Delivery assignment not found");
        return assignment;
    }

    private DeliveryCourier activeCourier(String email) {
        DeliveryCourier courier = couriers.findByEmailIgnoreCase(normalize(email))
                .orElseThrow(() -> new ApiExceptions.NotFound("Delivery account not found"));
        if (!courier.isActive()) throw new ApiExceptions.Unauthorized("Delivery account is inactive");
        return courier;
    }

    private DeliveryCourier courierById(Long id) {
        return couriers.findById(id).orElseThrow(() -> new ApiExceptions.NotFound("Delivery courier not found"));
    }

    private void requireStatus(DeliveryAssignment assignment, DeliveryStatus expected) {
        if (assignment.getStatus() != expected)
            throw new ApiExceptions.Conflict("Delivery must be " + expected.name().toLowerCase().replace('_', ' '));
    }

    private boolean isActive(DeliveryStatus status) {
        return status == DeliveryStatus.ASSIGNED || status == DeliveryStatus.ACCEPTED
                || status == DeliveryStatus.PICKED_UP || status == DeliveryStatus.OUT_FOR_DELIVERY
                || status == DeliveryStatus.ARRIVED_AT_CUSTOMER_LOCATION;
    }

    private LocalDateTime historyTimestamp(DeliveryAssignmentResponse assignment) {
        if (assignment.deliveredAt() != null) return assignment.deliveredAt();
        if (assignment.failedAt() != null) return assignment.failedAt();
        if (assignment.cancelledAt() != null) return assignment.cancelledAt();
        return assignment.rejectedAt() != null ? assignment.rejectedAt() : assignment.assignedAt();
    }

    private void clearLocation(DeliveryAssignment assignment) {
        assignment.setLatitude(null);
        assignment.setLongitude(null);
        assignment.setAccuracyMeters(null);
        assignment.setLocationUpdatedAt(null);
    }

    private void updateCourierDetails(DeliveryCourier courier, DeliveryCourierProfileUpdate request) {
        if (request.password() != null && !request.password().isBlank()) {
            courier.setPasswordHash(passwordEncoder.encode(request.password()));
        }
        if (request.profilePhotoUrl() != null) courier.setProfilePhotoUrl(blankToNull(request.profilePhotoUrl()));
        if (request.vehicleType() != null) courier.setVehicleType(blankToNull(request.vehicleType()));
        if (request.vehicleNumber() != null) courier.setVehicleNumber(blankToNull(request.vehicleNumber()));
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private Double coordinate(java.math.BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }

    private String normalize(String email) {
        return email.trim().toLowerCase();
    }
}
