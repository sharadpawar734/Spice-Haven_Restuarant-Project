package com.spicehaven.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "delivery_assignment", indexes = {
        @Index(name = "idx_delivery_courier_status", columnList = "courier_id,status"),
        @Index(name = "idx_delivery_status_assigned", columnList = "status,assigned_at")
})
@Getter
@Setter
@NoArgsConstructor
public class DeliveryAssignment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "assignment_id")
    private Long assignmentId;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id", nullable = false, unique = true)
    private CustomerOrder order;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "courier_id")
    private DeliveryCourier courier;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "rejected_by_courier_id")
    private DeliveryCourier rejectedByCourier;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private Enums.DeliveryStatus status = Enums.DeliveryStatus.ASSIGNED;

    @Column(name = "assigned_at")
    private LocalDateTime assignedAt;
    @Column(name = "accepted_at")
    private LocalDateTime acceptedAt;
    @Column(name = "rejected_at")
    private LocalDateTime rejectedAt;
    @Column(name = "picked_up_at")
    private LocalDateTime pickedUpAt;
    @Column(name = "out_for_delivery_at")
    private LocalDateTime outForDeliveryAt;
    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;
    @Column(name = "arrived_at")
    private LocalDateTime arrivedAt;
    @Column(name = "failed_at")
    private LocalDateTime failedAt;
    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;
    @Column(name = "failure_reason", length = 500)
    private String failureReason;

    @Column(precision = 10, scale = 7)
    private BigDecimal latitude;
    @Column(precision = 10, scale = 7)
    private BigDecimal longitude;
    @Column(name = "accuracy_meters", precision = 10, scale = 2)
    private BigDecimal accuracyMeters;
    @Column(name = "location_updated_at")
    private LocalDateTime locationUpdatedAt;
}
