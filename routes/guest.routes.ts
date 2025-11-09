import {
  createBooking,
  getAllProperties,
  getPropertyById,
  getUserBookings,
  cancelBooking,
  deleteBooking,
  addToFavorites,
  removeFromFavorites,
  getUserFavorites,
  checkFavoriteStatus,
  getUserNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  addReview,
  getPropertyReviews,
  canReviewProperty,
  createPaymentOrder,
  verifyPayment,
  handlePaymentFailure,
} from "../controllers/guest.controller.ts";
import { Router } from "express";

// Create a router.
const router = Router();

// Default route to check if guest routes are accessible.
router.get("/", (_, res) => {
  res.status(200).send({ data: "Guest Route" });
});

// ---------------------------------------------------------------------

// GUEST ROUTES

// Create a new booking in the database.
router.post("/create-booking", createBooking);

// Get all properties present in the database.
router.post("/get-all-properties", getAllProperties);

// Get a specific property by ID.
router.post("/get-property-by-id", getPropertyById);

// Get user bookings.
router.post("/get-user-bookings", getUserBookings);

// Cancel a booking.
router.post("/cancel-booking", cancelBooking);

// Delete a booking.
router.post("/delete-booking", deleteBooking);

// Add property to favorites.
router.post("/add-to-favorites", addToFavorites);

// Remove property from favorites.
router.post("/remove-from-favorites", removeFromFavorites);

// Get user's favorite properties.
router.post("/get-user-favorites", getUserFavorites);

// Check if property is in user's favorites.
router.post("/check-favorite-status", checkFavoriteStatus);

// Get user notifications with pagination.
router.post("/get-user-notifications", getUserNotifications);

// Get unread notification count.
router.post("/get-unread-notification-count", getUnreadNotificationCount);

// Mark notification as read.
router.post("/mark-notification-as-read", markNotificationAsRead);

// Mark all notifications as read.
router.post("/mark-all-notifications-as-read", markAllNotificationsAsRead);

// Add a review for a property.
router.post("/add-review", addReview);

// Get reviews for a property.
router.post("/get-property-reviews", getPropertyReviews);

// Check if user can review a property.
router.post("/can-review-property", canReviewProperty);

// Create Razorpay payment order.
router.post("/create-payment-order", createPaymentOrder);

// Verify Razorpay payment.
router.post("/verify-payment", verifyPayment);

// Handle payment failure.
router.post("/payment-failure", handlePaymentFailure);

// ---------------------------------------------------------------------

export default router;
