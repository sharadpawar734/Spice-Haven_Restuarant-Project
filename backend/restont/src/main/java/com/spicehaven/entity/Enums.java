package com.spicehaven.entity;

public final class Enums {
    private Enums() {
    }

    public enum OrderStatus {
        PENDING, CONFIRMED, PREPARING, COMPLETED, CANCELLED
    }

    public enum ReservationStatus {
        PENDING, CONFIRMED, CANCELLED, COMPLETED
    }

    public enum DeliveryStatus {
        ASSIGNED, ACCEPTED, REJECTED, PICKED_UP, OUT_FOR_DELIVERY, ARRIVED_AT_CUSTOMER_LOCATION,
        DELIVERED, DELIVERY_FAILED, CANCELLED
    }
}
