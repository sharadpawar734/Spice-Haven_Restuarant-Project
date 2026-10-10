package com.spicehaven;

import com.spicehaven.entity.Menu;
import com.spicehaven.repository.MenuRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import java.math.BigDecimal;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DeliveryPlatformIntegrationTests {
    @Autowired private MockMvc mvc;
    @Autowired private MenuRepository menus;

    @Test
    void courierCanAcceptProgressTrackAndUpdateOwnProfileAndAvailability() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = adminToken();
        String customerToken = customerToken("customer-" + unique + "@example.com");
        String otherCustomerToken = customerToken("other-" + unique + "@example.com");
        long courierId = createCourier(adminToken, "courier-" + unique + "@example.com");
        String courierToken = courierToken("courier-" + unique + "@example.com");
        long orderId = createOrder(customerToken, "42 Spice Lane");
        mvc.perform(get("/api/admin/orders?size=100")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.orderId == " + orderId + " && @.deliveryAddress == '42 Spice Lane')]").isNotEmpty());
        mvc.perform(get("/api/admin/delivery/queue")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.orderId == " + orderId + " && @.deliveryAddress == '42 Spice Lane')]").isNotEmpty());
        long assignmentId = assign(adminToken, orderId, courierId);
        mvc.perform(get("/api/admin/delivery/queue")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")]").isEmpty());

        mvc.perform(get("/api/admin/delivery/assignments")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].assignmentId").value(assignmentId))
                .andExpect(jsonPath("$[0].courier.fullName").value("Test Courier"))
                .andExpect(jsonPath("$[0].items[0].name").value("Delivery Test Dish"));
        mvc.perform(get("/api/admin/delivery/couriers?availableOnly=true")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + courierId + ")]").isEmpty());
        mvc.perform(get("/api/delivery/assignments/assigned")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].orderId").value(orderId))
                .andExpect(jsonPath("$[0].deliveryAddress").value("42 Spice Lane"));

        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andExpect(jsonPath("$.orderStatus").value("PENDING"))
                .andExpect(jsonPath("$.deliveryAddress").value("42 Spice Lane"))
                .andExpect(jsonPath("$.paymentStatus").value("UNPAID"));
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryLatitude").value(37.4219983))
                .andExpect(jsonPath("$.deliveryLongitude").value(-122.084));
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + otherCustomerToken))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/orders/" + orderId + "/tracking"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/delivery/queue")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isForbidden());

        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/accept")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"))
                .andExpect(jsonPath("$.acceptedAt").isNotEmpty());
        mvc.perform(put("/api/delivery/assignments/" + assignmentId + "/location")
                .header("Authorization", "Bearer " + courierToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"latitude\":37.4219983,\"longitude\":-122.084,\"accuracyMeters\":8.5}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latitude").value(37.4219983))
                .andExpect(jsonPath("$.longitude").value(-122.084))
                .andExpect(jsonPath("$.locationUpdatedAt").isNotEmpty());
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latitude").value(37.4219983))
                .andExpect(jsonPath("$.longitude").value(-122.084))
                .andExpect(jsonPath("$.deliveryLatitude").value(37.4219983))
                .andExpect(jsonPath("$.deliveryLongitude").value(-122.084))
                .andExpect(jsonPath("$.deliveryAddress").value("42 Spice Lane"));
        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/pickup")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PICKED_UP"));
        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/out-for-delivery")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("OUT_FOR_DELIVERY"));
        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/arrived")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ARRIVED_AT_CUSTOMER_LOCATION"))
                .andExpect(jsonPath("$.arrivedAt").isNotEmpty());
        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/delivered")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DELIVERED"))
                .andExpect(jsonPath("$.deliveredAt").isNotEmpty());

        MvcResult profileUpdate = mvc.perform(put("/api/delivery/profile")
                .header("Authorization", "Bearer " + courierToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"fullName":"Updated Courier","email":"updated-courier-%s@example.com","phone":"9876543211"}
                        """.formatted(unique)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.fullName").value("Updated Courier"))
                .andExpect(jsonPath("$.profile.phone").value("9876543211"))
                .andExpect(jsonPath("$.profile.profilePhotoUrl").value("https://example.com/courier.png"))
                .andExpect(jsonPath("$.profile.vehicleNumber").value("ABC-123"))
                .andExpect(jsonPath("$.session.token").isNotEmpty())
                .andExpect(jsonPath("$.profile.passwordHash").doesNotExist())
                .andReturn();
        courierToken = token(profileUpdate);
        mvc.perform(patch("/api/delivery/availability")
                .header("Authorization", "Bearer " + courierToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.available").value(true));
        mvc.perform(get("/api/delivery/assignments/history")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].status").value("DELIVERED"));
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.courier.fullName").value("Updated Courier"))
                .andExpect(jsonPath("$.courier.vehicleType").value("Motorcycle"));
    }

    @Test
    void failedDeliveryCanBeReassignedAndAdminCancellationReachesCustomerTracking() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = adminToken();
        String customerToken = customerToken("lifecycle-" + unique + "@example.com");
        String email = "lifecycle-courier-" + unique + "@example.com";
        long courierId = createCourier(adminToken, email);
        String courierToken = courierToken(email);
        long orderId = createOrder(customerToken, "84 Delivery Lifecycle Road");
        long assignmentId = assign(adminToken, orderId, courierId);

        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/accept")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));
        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/failed")
                .header("Authorization", "Bearer " + courierToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Customer was unavailable at the delivery location.\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DELIVERY_FAILED"))
                .andExpect(jsonPath("$.failedAt").isNotEmpty())
                .andExpect(jsonPath("$.failureReason").value("Customer was unavailable at the delivery location."));
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DELIVERY_FAILED"))
                .andExpect(jsonPath("$.failureReason").value("Customer was unavailable at the delivery location."));
        mvc.perform(get("/api/admin/delivery/queue")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")]").isNotEmpty());
        mvc.perform(get("/api/admin/delivery/couriers?availableOnly=true")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + courierId + ")]").isNotEmpty());

        mvc.perform(post("/api/admin/orders/" + orderId + "/delivery")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"courierId\":" + courierId + "}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("ASSIGNED"));
        mvc.perform(patch("/api/admin/orders/" + orderId + "/status")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(get("/api/orders/" + orderId + "/tracking")
                .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.cancelledAt").isNotEmpty());
    }

    @Test
    void rejectingDeliveryReturnsItToAdminQueueAndReleasesCourier() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = adminToken();
        String customerToken = customerToken("reject-" + unique + "@example.com");
        long courierId = createCourier(adminToken, "reject-courier-" + unique + "@example.com");
        String courierToken = courierToken("reject-courier-" + unique + "@example.com");
        long orderId = createOrder(customerToken, "9 Return Queue Road");
        long assignmentId = assign(adminToken, orderId, courierId);

        mvc.perform(patch("/api/delivery/assignments/" + assignmentId + "/reject")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.courier").doesNotExist());
        mvc.perform(get("/api/admin/delivery/queue")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")].orderId").isNotEmpty());
        mvc.perform(get("/api/admin/delivery/couriers?availableOnly=true")
                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + courierId + ")].available").value(true));
        mvc.perform(get("/api/delivery/assignments/history")
                .header("Authorization", "Bearer " + courierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.orderId == " + orderId + ")].status").value("REJECTED"));
    }

    @Test
    void adminCanToggleCourierActiveStateAndReassignAnActiveDelivery() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = adminToken();
        String customerToken = customerToken("reassign-" + unique + "@example.com");
        long firstCourierId = createCourier(adminToken, "first-" + unique + "@example.com");
        long secondCourierId = createCourier(adminToken, "second-" + unique + "@example.com");
        String firstCourierToken = courierToken("first-" + unique + "@example.com");
        long orderId = createOrder(customerToken, "12 Reassignment Road");
        long assignmentId = assign(adminToken, orderId, firstCourierId);

        mvc.perform(patch("/api/admin/delivery/couriers/" + firstCourierId + "/active")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.available").value(false));
        mvc.perform(patch("/api/admin/delivery/couriers/" + firstCourierId + "/active")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"active\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));

        mvc.perform(post("/api/admin/orders/" + orderId + "/delivery")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"courierId\":" + secondCourierId + "}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.assignmentId").value(assignmentId))
                .andExpect(jsonPath("$.courier.id").value(secondCourierId));
        mvc.perform(get("/api/delivery/profile")
                .header("Authorization", "Bearer " + firstCourierToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true));
    }

    @Test
    void deliveryRegistrationCanLoginWithCaseInsensitiveEmailAndAccessProtectedProfile() throws Exception {
        String unique = UUID.randomUUID().toString().substring(0, 8);
        String email = "applicant-" + unique + "@example.com";
        MvcResult registration = mvc.perform(post("/api/delivery/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"fullName":"New Applicant","email":"%s","phone":"9876543213","password":"applicant-password"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fullName").value("New Applicant"))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andReturn();

        mvc.perform(post("/api/delivery/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email":"%s","password":"wrong-password"}
                        """.formatted(email)))
                .andExpect(status().isUnauthorized());

        MvcResult login = mvc.perform(post("/api/delivery/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email":"%s","password":"applicant-password"}
                        """.formatted(email.toUpperCase())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.role").value("DELIVERY"))
                .andReturn();
        String deliveryToken = token(login);

        mvc.perform(get("/api/delivery/profile")
                .header("Authorization", "Bearer " + deliveryToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(extractId(
                        registration.getResponse().getContentAsString(), "id")))
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.fullName").value("New Applicant"));
    }

    private String adminToken() throws Exception {
        MvcResult result = mvc.perform(post("/api/admin/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"admin@example.com\",\"password\":\"test-admin-password\"}"))
                .andExpect(status().isOk()).andReturn();
        return token(result);
    }

    private String customerToken(String email) throws Exception {
        MvcResult result = mvc.perform(post("/api/customer/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"fullName":"Test Customer","email":"%s","phone":"9876543210","password":"customer-password"}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn();
        return token(result);
    }

    private long createCourier(String adminToken, String email) throws Exception {
        MvcResult result = mvc.perform(post("/api/admin/delivery/couriers")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"fullName":"Test Courier","email":"%s","phone":"9876543212","password":"courier-password","profilePhotoUrl":"https://example.com/courier.png","vehicleType":"Motorcycle","vehicleNumber":"ABC-123"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.vehicleType").value("Motorcycle"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andReturn();
        return extractId(result.getResponse().getContentAsString(), "id");
    }

    private String courierToken(String email) throws Exception {
        MvcResult result = mvc.perform(post("/api/delivery/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email":"%s","password":"courier-password"}
                        """.formatted(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("DELIVERY"))
                .andReturn();
        return token(result);
    }

    private long createOrder(String customerToken, String address) throws Exception {
        Menu menu = new Menu();
        menu.setItemName("Delivery Test Dish");
        menu.setCategory("Test");
        menu.setCostPrice(new BigDecimal("1.00"));
        menu.setPrice(new BigDecimal("5.00"));
        menu.setAvailable(true);
        menu = menus.save(menu);
        MvcResult result = mvc.perform(post("/api/orders")
                .header("Authorization", "Bearer " + customerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"paymentMethod":"CASH_ON_DELIVERY","deliveryAddress":"%s","deliveryLatitude":37.4219983,"deliveryLongitude":-122.084,"items":[{"menuId":%d,"quantity":1}]}
                        """.formatted(address, menu.getMenuId())))
                .andExpect(status().isCreated()).andReturn();
        return extractId(result.getResponse().getContentAsString(), "orderId");
    }

    private long assign(String adminToken, long orderId, long courierId) throws Exception {
        MvcResult result = mvc.perform(post("/api/admin/orders/" + orderId + "/delivery")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"courierId\":%d}".formatted(courierId)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("ASSIGNED"))
                .andReturn();
        return extractId(result.getResponse().getContentAsString(), "assignmentId");
    }

    private String token(MvcResult result) throws Exception {
        Matcher matcher = Pattern.compile("\"token\":\"([^\"]+)\"")
                .matcher(result.getResponse().getContentAsString());
        if (!matcher.find()) throw new AssertionError("No token in login response");
        return matcher.group(1);
    }

    private long extractId(String json, String property) {
        Matcher matcher = Pattern.compile("\"" + property + "\":(\\d+)").matcher(json);
        if (!matcher.find()) throw new AssertionError("No " + property + " in response");
        return Long.parseLong(matcher.group(1));
    }
}
