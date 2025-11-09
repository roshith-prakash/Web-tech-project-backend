import upload from "../utils/multer.js";
import {
  createProperty,
  getHostProperties,
  updateProperty,
  deleteProperty,
  removePropertyImage,
  cancelHostBooking,
  acceptBooking,
  rejectBooking,
  completeBooking,
  replyToReview,
  updateReviewReply,
  deleteReviewReply,
} from "../controllers/host.controller.ts";
import { Router } from "express";

// Create a router.
const router = Router();

// Default route to check if Host routes are accessible.
router.get("/", (_, res) => {
  res.status(200).send({ data: "Host Route" });
});

// ---------------------------------------------------------------------

// HOST ROUTES

// Add a new property to the database.
router.post("/add-property", upload.array("files"), createProperty);

// Get all properties for a host.
router.post("/get-properties", getHostProperties);

// Update a property.
router.post("/update-property", upload.array("files"), updateProperty);

// Delete a property.
router.post("/delete-property", deleteProperty);

// Remove an image from a property.
router.post("/remove-property-image", removePropertyImage);

// Cancel a booking as host.
router.post("/cancel-booking", cancelHostBooking);

// Accept/confirm a pending booking.
router.post("/accept-booking", acceptBooking);

// Reject a pending booking.
router.post("/reject-booking", rejectBooking);

// Mark a booking as completed.
router.post("/complete-booking", completeBooking);

// Reply to a review.
router.post("/reply-to-review", replyToReview);

// Update host reply to a review.
router.post("/update-review-reply", updateReviewReply);

// Delete host reply from a review.
router.post("/delete-review-reply", deleteReviewReply);

// ---------------------------------------------------------------------

export default router;
