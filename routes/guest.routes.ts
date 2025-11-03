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

// ---------------------------------------------------------------------

export default router;
