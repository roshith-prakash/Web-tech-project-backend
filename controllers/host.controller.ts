import { v2 as cloudinary } from "cloudinary";
import type { Request, Response } from "express";
import { prisma } from "../utils/prismaClient.ts";

// Create a new property (from previous response)
export const createProperty = async (
  req: Request,
  res: Response
): Promise<void> => {
  const {
    title,
    description,
    location,
    pricePerNight: pricePerNightStr,
    latitude: latitudeStr,
    longitude: longitudeStr,
    currency = "USD",
    blockedDates: blockedDatesStr,
    userId,
  } = req.body;

  try {
    const parsedPricePerNight = parseFloat(String(pricePerNightStr)) || 0;
    const parsedLatitude = latitudeStr
      ? parseFloat(String(latitudeStr))
      : undefined;
    const parsedLongitude = longitudeStr
      ? parseFloat(String(longitudeStr))
      : undefined;

    let parsedBlockedDates: { startDate: string; endDate: string }[] = [];
    if (blockedDatesStr) {
      try {
        parsedBlockedDates = JSON.parse(blockedDatesStr);
      } catch (parseErr) {
        console.error("Invalid blockedDates format:", parseErr);
        res.status(400).json({ error: "Invalid blockedDates format" });
        return;
      }
    }

    console.log(req?.files);

    let imageUrls: string[] = [];

    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      const uploadPromises = req.files.map(async (file) => {
        try {
          const result = await cloudinary.uploader.upload(file.path, {
            folder: "airbnb/properties",
            resource_type: "image",
            transformation: [
              { width: 1200, height: 800, crop: "limit", quality: "auto" },
              { fetch_format: "auto" },
            ],
          });
          return result.secure_url;
        } catch (error) {
          console.error("Cloudinary upload failed:", error);
          throw error;
        }
      });

      imageUrls = await Promise.all(uploadPromises);
    }

    const property = await prisma.property.create({
      data: {
        title,
        description: description || null,
        location,
        pricePerNight: parsedPricePerNight,
        latitude: parsedLatitude || null,
        longitude: parsedLongitude || null,
        currency,
        blockedDates: parsedBlockedDates,
        imageUrls,
        hostId: userId,
      },
    });

    res.status(201).json(property);
  } catch (error) {
    console.error("Error creating property:", error);
    res.status(500).json({ error: "Failed to create property" });
  }
};

// Get all properties for a specific host
export const getHostProperties = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId } = req.body;

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    const properties = await prisma.property.findMany({
      where: { hostId: userId },
      include: {
        bookings: {
          select: {
            id: true,
            startDate: true,
            endDate: true,
            status: true,
            totalAmount: true,
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
        },
        reviews: {
          select: {
            id: true,
            rating: true,
            comment: true,
            createdAt: true,
            user: {
              select: {
                name: true,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    res.status(200).json({ properties });
  } catch (error) {
    console.error("Error fetching host properties:", error);
    res.status(500).json({ error: "Failed to fetch properties" });
  }
};

// Update a property
export const updateProperty = async (
  req: Request,
  res: Response
): Promise<void> => {
  const {
    propertyId,
    title,
    description,
    location,
    pricePerNight: pricePerNightStr,
    latitude: latitudeStr,
    longitude: longitudeStr,
    currency = "USD",
    blockedDates: blockedDatesStr,
    userId,
  } = req.body;

  try {
    if (!propertyId || !userId) {
      res.status(400).json({ error: "Property ID and User ID are required" });
      return;
    }

    // Verify the property belongs to the user
    const existingProperty = await prisma.property.findFirst({
      where: { id: propertyId, hostId: userId },
    });

    if (!existingProperty) {
      res.status(404).json({ error: "Property not found or access denied" });
      return;
    }

    const parsedPricePerNight = pricePerNightStr
      ? parseFloat(String(pricePerNightStr))
      : existingProperty.pricePerNight;
    const parsedLatitude = latitudeStr
      ? parseFloat(String(latitudeStr))
      : existingProperty.latitude;
    const parsedLongitude = longitudeStr
      ? parseFloat(String(longitudeStr))
      : existingProperty.longitude;

    let parsedBlockedDates: any = existingProperty.blockedDates;
    if (blockedDatesStr) {
      try {
        parsedBlockedDates = JSON.parse(blockedDatesStr);
      } catch (parseErr) {
        console.error("Invalid blockedDates format:", parseErr);
        res.status(400).json({ error: "Invalid blockedDates format" });
        return;
      }
    }

    let imageUrls = existingProperty.imageUrls;

    // Handle new image uploads
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      const uploadPromises = req.files.map(async (file) => {
        try {
          const result = await cloudinary.uploader.upload(file.path, {
            folder: "airbnb/properties",
            resource_type: "image",
            transformation: [
              { width: 1200, height: 800, crop: "limit", quality: "auto" },
              { fetch_format: "auto" },
            ],
          });
          return result.secure_url;
        } catch (error) {
          console.error("Cloudinary upload failed:", error);
          throw error;
        }
      });

      const newImageUrls = await Promise.all(uploadPromises);
      imageUrls = [...imageUrls, ...newImageUrls];
    }

    const updatedProperty = await prisma.property.update({
      where: { id: propertyId },
      data: {
        title: title || existingProperty.title,
        description: description !== undefined ? description : existingProperty.description,
        location: location || existingProperty.location,
        pricePerNight: parsedPricePerNight,
        latitude: parsedLatitude,
        longitude: parsedLongitude,
        currency: currency || existingProperty.currency,
        blockedDates: parsedBlockedDates,
        imageUrls,
      },
    });

    res.status(200).json(updatedProperty);
  } catch (error) {
    console.error("Error updating property:", error);
    res.status(500).json({ error: "Failed to update property" });
  }
};

// Delete a property
export const deleteProperty = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { propertyId, userId } = req.body;

  try {
    if (!propertyId || !userId) {
      res.status(400).json({ error: "Property ID and User ID are required" });
      return;
    }

    // Verify the property belongs to the user
    const existingProperty = await prisma.property.findFirst({
      where: { id: propertyId, hostId: userId },
      include: {
        bookings: {
          where: {
            status: {
              in: ["PENDING", "CONFIRMED"],
            },
          },
        },
      },
    });

    if (!existingProperty) {
      res.status(404).json({ error: "Property not found or access denied" });
      return;
    }

    // Check if there are active bookings
    if (existingProperty.bookings.length > 0) {
      res.status(400).json({
        error: "Cannot delete property with active bookings. Please wait for bookings to complete or cancel them first.",
      });
      return;
    }

    // Delete related records first to avoid foreign key constraints

    // Step 1: Get all bookings for this property
    const allBookings = await prisma.booking.findMany({
      where: { propertyId },
      select: { id: true },
    });

    const bookingIds = allBookings.map(b => b.id);

    // Step 2: Delete payments associated with these bookings
    if (bookingIds.length > 0) {
      await prisma.payment.deleteMany({
        where: { bookingId: { in: bookingIds } },
      });

      // Step 3: Delete refunds associated with these bookings
      await prisma.refund.deleteMany({
        where: { bookingId: { in: bookingIds } },
      });
    }

    // Step 4: Delete all reviews for this property
    await prisma.review.deleteMany({
      where: { propertyId },
    });

    // Step 5: Delete all bookings for this property
    await prisma.booking.deleteMany({
      where: { propertyId },
    });

    // Step 6: Remove property from all favorites
    const favorites = await prisma.favorite.findMany({
      where: {
        propertyIds: {
          has: propertyId,
        },
      },
    });

    for (const favorite of favorites) {
      await prisma.favorite.update({
        where: { id: favorite.id },
        data: {
          propertyIds: favorite.propertyIds.filter((id) => id !== propertyId),
        },
      });
    }

    // Step 7: Finally delete the property
    await prisma.property.delete({
      where: { id: propertyId },
    });

    res.status(200).json({ message: "Property deleted successfully" });
  } catch (error) {
    console.error("Error deleting property:", error);
    res.status(500).json({ error: "Failed to delete property" });
  }
};

// Remove image from property
export const removePropertyImage = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { propertyId, imageUrl, userId } = req.body;

  try {
    if (!propertyId || !imageUrl || !userId) {
      res.status(400).json({ error: "Property ID, image URL, and User ID are required" });
      return;
    }

    // Verify the property belongs to the user
    const existingProperty = await prisma.property.findFirst({
      where: { id: propertyId, hostId: userId },
    });

    if (!existingProperty) {
      res.status(404).json({ error: "Property not found or access denied" });
      return;
    }

    // Remove the image URL from the array
    const updatedImageUrls = existingProperty.imageUrls.filter(
      (url) => url !== imageUrl
    );

    const updatedProperty = await prisma.property.update({
      where: { id: propertyId },
      data: {
        imageUrls: updatedImageUrls,
      },
    });

    res.status(200).json(updatedProperty);
  } catch (error) {
    console.error("Error removing property image:", error);
    res.status(500).json({ error: "Failed to remove image" });
  }
};

// Cancel a booking as host
export const cancelHostBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, hostId } = req.body;

  console.log("🔄 Host cancel booking request received:", { bookingId, hostId });

  try {
    if (!bookingId || !hostId) {
      console.log("❌ Missing required fields:", { bookingId, hostId });
      res.status(400).json({ error: "Booking ID and Host ID are required" });
      return;
    }

    // Find the booking and verify it belongs to the host's property
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the host's property
    if (booking.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to cancel this booking" });
      return;
    }

    // Check if booking can be cancelled (hasn't started yet)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDate = new Date(booking.startDate);
    startDate.setHours(0, 0, 0, 0);

    if (startDate <= today) {
      res.status(400).json({
        error: "Cannot cancel booking that has already started or is in the past"
      });
      return;
    }

    // Check if booking is already cancelled
    if (booking.status === "CANCELLED") {
      res.status(400).json({ error: "Booking is already cancelled" });
      return;
    }

    // Update booking status to cancelled
    const updatedBooking = await prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "CANCELLED",
        updatedAt: new Date(),
      },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            location: true,
            imageUrls: true,
            currency: true,
            host: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
            transactionDate: true,
          },
        },
      },
    });

    // Update payment status to failed for cancelled bookings
    await prisma.payment.updateMany({
      where: { bookingId },
      data: {
        status: "FAILED",
      },
    });

    // Create refund if payment was successful
    if (updatedBooking.payment && updatedBooking.payment.status === "SUCCESS") {
      await prisma.refund.create({
        data: {
          bookingId: booking.id,
          userId: booking.userId,
          amount: booking.totalAmount,
          status: "PENDING",
          reason: "Booking cancelled by host",
        },
      });

      // Notify user about refund
      await prisma.notification.create({
        data: {
          message: `Refund initiated for cancelled booking of ${booking.property.title}. Amount: ${updatedBooking.property.currency || "USD"} ${booking.totalAmount.toFixed(2)}`,
          type: "UPDATE",
          read: false,
          userId: booking.user.id,
        },
      });
    }

    // Create notification for guest
    await prisma.notification.create({
      data: {
        message: `Your booking for ${booking.property.title} from ${booking.startDate.toLocaleDateString('en-GB')} to ${booking.endDate.toLocaleDateString('en-GB')} has been cancelled by the host`,
        type: "BOOKING",
        read: false,
        userId: booking.user.id,
      },
    });

    console.log("✅ Host booking cancelled successfully:", updatedBooking.id);
    res.status(200).json({
      message: "Booking cancelled successfully",
      booking: updatedBooking
    });
  } catch (error) {
    console.error("❌ Error cancelling host booking:", error);
    res.status(500).json({ error: "Failed to cancel booking" });
  }
};

// Accept/Confirm a pending booking
export const acceptBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, hostId } = req.body;

  console.log("✅ Host accept booking request:", { bookingId, hostId });

  try {
    if (!bookingId || !hostId) {
      res.status(400).json({ error: "Booking ID and Host ID are required" });
      return;
    }

    // Find the booking and verify it belongs to the host's property
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        payment: true,
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the host's property
    if (booking.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to accept this booking" });
      return;
    }

    // Check if booking is pending
    if (booking.status !== "PENDING") {
      res.status(400).json({
        error: `Cannot accept booking with status: ${booking.status}`
      });
      return;
    }

    // Check if payment is successful (payment should be completed before host can accept)
    if (!booking.payment || booking.payment.status !== "SUCCESS") {
      res.status(400).json({
        error: "Cannot accept booking without successful payment. Guest needs to complete payment first."
      });
      return;
    }

    // Update booking status to confirmed
    const updatedBooking = await prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "CONFIRMED",
        updatedAt: new Date(),
      },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            location: true,
            imageUrls: true,
            currency: true,
          },
        },
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        payment: true,
      },
    });

    // Create notification for guest
    await prisma.notification.create({
      data: {
        message: `Great news! Your booking for ${booking.property.title} has been confirmed by the host`,
        type: "CONFIRMED",
        read: false,
        userId: booking.user.id,
      },
    });

    console.log("✅ Booking accepted successfully:", updatedBooking.id);
    res.status(200).json({
      message: "Booking accepted successfully",
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("❌ Error accepting booking:", error);
    res.status(500).json({ error: "Failed to accept booking" });
  }
};

// Reject a pending booking
export const rejectBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, hostId, reason } = req.body;

  console.log("❌ Host reject booking request:", { bookingId, hostId, reason });

  try {
    if (!bookingId || !hostId) {
      res.status(400).json({ error: "Booking ID and Host ID are required" });
      return;
    }

    // Find the booking and verify it belongs to the host's property
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the host's property
    if (booking.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to reject this booking" });
      return;
    }

    // Check if booking is pending
    if (booking.status !== "PENDING") {
      res.status(400).json({
        error: `Cannot reject booking with status: ${booking.status}`
      });
      return;
    }

    // Update booking status to cancelled
    const updatedBooking = await prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "CANCELLED",
        updatedAt: new Date(),
      },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            location: true,
            imageUrls: true,
            currency: true,
          },
        },
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        payment: true,
      },
    });

    // Update payment status to failed
    await prisma.payment.updateMany({
      where: { bookingId },
      data: {
        status: "FAILED",
      },
    });

    // Create refund if payment was successful
    if (updatedBooking.payment && updatedBooking.payment.status === "SUCCESS") {
      await prisma.refund.create({
        data: {
          bookingId: booking.id,
          userId: booking.userId,
          amount: booking.totalAmount,
          status: "PENDING",
          reason: reason || "Booking rejected by host",
        },
      });

      // Notify user about refund
      await prisma.notification.create({
        data: {
          message: `Refund initiated for rejected booking of ${booking.property.title}. Amount: ${updatedBooking.property.currency || "USD"} ${booking.totalAmount.toFixed(2)}`,
          type: "UPDATE",
          read: false,
          userId: booking.user.id,
        },
      });
    }

    // Create notification for guest
    const reasonText = reason ? `: ${reason}` : "";
    await prisma.notification.create({
      data: {
        message: `Your booking for ${booking.property.title} has been declined by the host${reasonText}`,
        type: "BOOKING",
        read: false,
        userId: booking.user.id,
      },
    });

    console.log("❌ Booking rejected successfully:", updatedBooking.id);
    res.status(200).json({
      message: "Booking rejected successfully",
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("❌ Error rejecting booking:", error);
    res.status(500).json({ error: "Failed to reject booking" });
  }
};

// Mark booking as completed
export const completeBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, hostId } = req.body;

  console.log("🏁 Host complete booking request:", { bookingId, hostId });

  try {
    if (!bookingId || !hostId) {
      res.status(400).json({ error: "Booking ID and Host ID are required" });
      return;
    }

    // Find the booking and verify it belongs to the host's property
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the host's property
    if (booking.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to complete this booking" });
      return;
    }

    // Check if booking is confirmed
    if (booking.status !== "CONFIRMED") {
      res.status(400).json({
        error: `Cannot complete booking with status: ${booking.status}. Only confirmed bookings can be completed.`
      });
      return;
    }

    // Check if booking end date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(booking.endDate);
    endDate.setHours(0, 0, 0, 0);

    if (endDate > today) {
      res.status(400).json({
        error: "Cannot complete booking before the end date"
      });
      return;
    }

    // Update booking status to completed
    const updatedBooking = await prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "COMPLETED",
        updatedAt: new Date(),
      },
      include: {
        property: {
          select: {
            id: true,
            title: true,
            location: true,
            imageUrls: true,
            currency: true,
          },
        },
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        payment: true,
      },
    });

    // Create notification for guest
    await prisma.notification.create({
      data: {
        message: `Your stay at ${booking.property.title} has been completed. We hope you enjoyed your stay! Please leave a review.`,
        type: "REVIEW",
        read: false,
        userId: booking.user.id,
      },
    });

    console.log("🏁 Booking completed successfully:", updatedBooking.id);
    res.status(200).json({
      message: "Booking marked as completed successfully",
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("❌ Error completing booking:", error);
    res.status(500).json({ error: "Failed to complete booking" });
  }
};

// Reply to a review (host only)
export const replyToReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { reviewId, hostId, hostReply } = req.body;

  console.log("💬 Host replying to review:", { reviewId, hostId });

  try {
    if (!reviewId || !hostId || !hostReply) {
      res.status(400).json({ error: "Review ID, Host ID, and reply are required" });
      return;
    }

    // Find the review and verify it belongs to host's property
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      include: {
        property: {
          select: {
            hostId: true,
            title: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!review) {
      res.status(404).json({ error: "Review not found" });
      return;
    }

    // Check if the property belongs to the host
    if (review.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to reply to this review" });
      return;
    }

    // Update review with host reply
    const updatedReview = await prisma.review.update({
      where: { id: reviewId },
      data: {
        hostReply,
        hostRepliedAt: new Date(),
        updatedAt: new Date(),
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            photoURL: true,
          },
        },
        property: {
          select: {
            title: true,
          },
        },
      },
    });

    // Create notification for the reviewer
    await prisma.notification.create({
      data: {
        message: `The host replied to your review for ${review.property.title}`,
        type: "REVIEW",
        read: false,
        userId: review.user.id,
      },
    });

    console.log("✅ Host reply added successfully:", updatedReview.id);

    res.status(200).json({
      message: "Reply added successfully",
      review: updatedReview,
    });
  } catch (error) {
    console.error("❌ Error adding host reply:", error);
    res.status(500).json({ error: "Failed to add reply" });
  }
};

// Update host reply to a review
export const updateReviewReply = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { reviewId, hostId, hostReply } = req.body;

  console.log("✏️ Host updating review reply:", { reviewId, hostId });

  try {
    if (!reviewId || !hostId || !hostReply) {
      res.status(400).json({ error: "Review ID, Host ID, and reply are required" });
      return;
    }

    // Find the review and verify it belongs to host's property
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      include: {
        property: {
          select: {
            hostId: true,
          },
        },
      },
    });

    if (!review) {
      res.status(404).json({ error: "Review not found" });
      return;
    }

    // Check if the property belongs to the host
    if (review.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to update this reply" });
      return;
    }

    // Update review reply
    const updatedReview = await prisma.review.update({
      where: { id: reviewId },
      data: {
        hostReply,
        updatedAt: new Date(),
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            photoURL: true,
          },
        },
      },
    });

    console.log("✅ Host reply updated successfully:", updatedReview.id);

    res.status(200).json({
      message: "Reply updated successfully",
      review: updatedReview,
    });
  } catch (error) {
    console.error("❌ Error updating host reply:", error);
    res.status(500).json({ error: "Failed to update reply" });
  }
};

// Delete host reply from a review
export const deleteReviewReply = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { reviewId, hostId } = req.body;

  console.log("🗑️ Host deleting review reply:", { reviewId, hostId });

  try {
    if (!reviewId || !hostId) {
      res.status(400).json({ error: "Review ID and Host ID are required" });
      return;
    }

    // Find the review and verify it belongs to host's property
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
      include: {
        property: {
          select: {
            hostId: true,
          },
        },
      },
    });

    if (!review) {
      res.status(404).json({ error: "Review not found" });
      return;
    }

    // Check if the property belongs to the host
    if (review.property.hostId !== hostId) {
      res.status(403).json({ error: "Unauthorized to delete this reply" });
      return;
    }

    // Remove host reply
    const updatedReview = await prisma.review.update({
      where: { id: reviewId },
      data: {
        hostReply: null,
        hostRepliedAt: null,
        updatedAt: new Date(),
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            photoURL: true,
          },
        },
      },
    });

    console.log("✅ Host reply deleted successfully:", updatedReview.id);

    res.status(200).json({
      message: "Reply deleted successfully",
      review: updatedReview,
    });
  } catch (error) {
    console.error("❌ Error deleting host reply:", error);
    res.status(500).json({ error: "Failed to delete reply" });
  }
};
