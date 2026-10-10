package com.spicehaven.repository;

import com.spicehaven.entity.DeliveryAssignment;
import com.spicehaven.entity.Enums.DeliveryStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface DeliveryAssignmentRepository extends JpaRepository<DeliveryAssignment, Long> {
    Optional<DeliveryAssignment> findByOrder_OrderId(Long orderId);
    List<DeliveryAssignment> findByCourier_EmailAndStatusInOrderByAssignedAtDesc(String email, List<DeliveryStatus> statuses);
    List<DeliveryAssignment> findByCourierIsNullOrderByAssignedAtAsc();
    List<DeliveryAssignment> findAllByOrderByAssignedAtDesc();

    List<DeliveryAssignment> findByRejectedByCourier_EmailAndStatusOrderByRejectedAtDesc(String email, DeliveryStatus status);
}
