import type { Request, Response } from "express";
import { prisma } from "../utils/prismaClient.ts";
import razorpay from "../utils/razorpay.js";
import crypto from "crypto";

// Create a new booking
export const createBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const {
    propertyId,
    startDate: startDateStr,
    endDate: endDateStr,
    userId,
  } = req.body;

  try {
    // Validate inputs
    if (!propertyId || !startDateStr || !endDateStr) {
      res.status(400).json({
        error: "Missing required fields: propertyId, startDate, endDate",
      });
      return;
    }

    // Parse dates more carefully to avoid timezone issues
    console.log("📅 Raw date strings received:", { startDateStr, endDateStr });

    // Create dates at midnight UTC to avoid timezone conversion
    const startDate = new Date(startDateStr + 'T00:00:00.000Z');
    const endDate = new Date(endDateStr + 'T00:00:00.000Z');

    console.log("📅 Parsed dates:", {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      startDateLocal: startDate.toLocaleDateString(),
      endDateLocal: endDate.toLocaleDateString()
    });

    if (
      isNaN(startDate.getTime()) ||
      isNaN(endDate.getTime()) ||
      startDate >= endDate
    ) {
      console.log("❌ Invalid date range:", { startDate, endDate });
      res.status(400).json({ error: "Invalid date range" });
      return;
    }

    // Fetch property with existing bookings and host
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      include: { bookings: true, host: true },
    });

    if (!property) {
      res.status(404).json({ error: "Property not found" });
      return;
    }

    // Check for overlap with existing bookings (exclude cancelled bookings)
    const hasBookingOverlap = property.bookings.some((booking) => {
      // Skip cancelled bookings as they don't block availability
      if (booking.status === "CANCELLED") {
        return false;
      }
      const existingStart = new Date(booking.startDate);
      const existingEnd = new Date(booking.endDate);
      return startDate <= existingEnd && endDate >= existingStart;
    });

    if (hasBookingOverlap) {
      res
        .status(400)
        .json({ error: "Requested dates overlap with existing bookings" });
      return;
    }

    // Check for overlap with blockedDates
    //@ts-expect-error json fields
    const blockedDates: { startDate: string; endDate: string }[] =
      property.blockedDates || [];

    const hasBlockedDateOverlap = blockedDates.some((range) => {
      const blockedStart = new Date(range.startDate);
      const blockedEnd = new Date(range.endDate);
      return startDate <= blockedEnd && endDate >= blockedStart;
    });

    if (hasBlockedDateOverlap) {
      res
        .status(400)
        .json({ error: "Requested dates overlap with blocked dates" });
      return;
    }

    // Calculate totalAmount
    const nights = Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const totalAmount = property.pricePerNight * nights;

    // Create booking
    const booking = await prisma.booking.create({
      data: {
        propertyId,
        userId: userId, // Use authenticated user's ID
        startDate,
        endDate,
        totalAmount,
        status: "PENDING",
      },
    });

    console.log("💾 Created booking:", {
      id: booking.id,
      startDate: booking.startDate,
      endDate: booking.endDate,
      totalAmount: booking.totalAmount,
      status: booking.status
    });

    // Create payment
    await prisma.payment.create({
      data: {
        amount: totalAmount,
        status: "PENDING",
        bookingId: booking.id,
      },
    });

    // Create notification for host
    await prisma.notification.create({
      data: {
        message: `New booking request for ${property.title} from ${startDate.toLocaleDateString('en-GB')
          } to ${endDate.toLocaleDateString('en-GB')}`,
        type: "BOOKING",
        read: false,
        userId: property.hostId,
      },
    });

    res.status(201).json(booking);
  } catch (error) {
    console.error("Error creating booking:", error);
    res.status(500).json({ error: "Failed to create booking" });
  }
};

// Get user bookings
export const getUserBookings = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId } = req.body;

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    const bookings = await prisma.booking.findMany({
      where: { userId },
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
      orderBy: {
        createdAt: "desc",
      },
    });

    console.log("📋 Fetched bookings for user:", userId);
    console.log("📊 Bookings data sample:", bookings.length > 0 ? {
      id: bookings[0].id,
      startDate: bookings[0].startDate,
      endDate: bookings[0].endDate,
      totalAmount: bookings[0].totalAmount,
      status: bookings[0].status
    } : "No bookings found");

    res.status(200).json({ bookings });
  } catch (error) {
    console.error("Error fetching user bookings:", error);
    res.status(500).json({ error: "Failed to fetch bookings" });
  }
};

export const getAllProperties = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { page = 1, limit = 12, search = "", checkIn, checkOut } = req.body;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build search conditions
    const searchConditions = search
      ? {
        OR: [
          { title: { contains: search, mode: "insensitive" as const } },
          { location: { contains: search, mode: "insensitive" as const } },
          { description: { contains: search, mode: "insensitive" as const } },
          {
            host: {
              name: { contains: search, mode: "insensitive" as const },
            },
          },
        ],
      }
      : {};

    // Get total count for pagination
    const total = await prisma.property.count({
      where: searchConditions,
    });

    // Fetch properties with pagination
    let properties = await prisma.property.findMany({
      where: searchConditions,
      include: {
        host: {
          select: {
            id: true,
            name: true,
            email: true,
            photoURL: true,
          },
        },
        bookings: checkIn && checkOut ? {
          where: {
            status: {
              in: ["PENDING", "CONFIRMED"],
            },
          },
          select: {
            startDate: true,
            endDate: true,
            status: true,
          },
        } : false,
        reviews: {
          select: {
            rating: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: limitNum,
    });

    // Filter properties by date availability if dates are provided
    if (checkIn && checkOut) {
      const checkInDate = new Date(checkIn);
      const checkOutDate = new Date(checkOut);

      console.log("🗓️ Filtering properties by dates:", {
        checkIn: checkInDate.toISOString(),
        checkOut: checkOutDate.toISOString()
      });

      properties = properties.filter((property) => {
        // Check for booking conflicts
        const hasBookingConflict = property.bookings?.some((booking) => {
          const bookingStart = new Date(booking.startDate);
          const bookingEnd = new Date(booking.endDate);

          // Check if requested dates overlap with existing booking
          return checkInDate < bookingEnd && checkOutDate > bookingStart;
        });

        // Check for blocked date conflicts
        const blockedDates = property.blockedDates || [];
        const hasBlockedDateConflict = blockedDates.some((range: any) => {
          const blockedStart = new Date(range.startDate);
          const blockedEnd = new Date(range.endDate);

          // Check if requested dates overlap with blocked dates
          return checkInDate < blockedEnd && checkOutDate > blockedStart;
        });

        // Property is available if no conflicts
        return !hasBookingConflict && !hasBlockedDateConflict;
      });

      console.log(`✅ Filtered ${properties.length} available properties out of original query`);
    }

    // Clean up the response - remove bookings and add review stats
    const cleanProperties = properties.map(property => {
      const { bookings, reviews, ...cleanProperty } = property;

      // Calculate review statistics
      const totalReviews = reviews.length;
      const averageRating = totalReviews > 0
        ? reviews.reduce((sum, review) => sum + review.rating, 0) / totalReviews
        : 0;

      return {
        ...cleanProperty,
        averageRating: Math.round(averageRating * 10) / 10, // Round to 1 decimal
        totalReviews,
      };
    });

    const hasMore = skip + cleanProperties.length < total;

    res.status(200).json({
      properties: cleanProperties,
      hasMore,
      total: checkIn && checkOut ? cleanProperties.length : total, // Adjust total for date filtering
      page: pageNum,
      limit: limitNum,
    });
  } catch (error) {
    console.error("Error fetching properties:", error);
    res.status(500).json({ error: "Failed to load properties" });
  }
};

// POST /api/guest/get-property-by-id - Fetch single property with details
export const getPropertyById = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { id } = req.body;

  try {
    const property = await prisma.property.findUnique({
      where: { id },
      include: {
        host: {
          select: {
            id: true,
            name: true,
            email: true,
            photoURL: true,
          },
        },
        bookings: {
          select: {
            startDate: true,
            endDate: true,
            status: true,
          },
          where: {
            status: {
              in: ["PENDING", "CONFIRMED"],
            },
          },
        },
        reviews: {
          include: {
            user: {
              select: {
                name: true,
                photoURL: true,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
          take: 5, // Get latest 5 reviews for property details page
        },
      },
    });

    if (!property) {
      res.status(404).json({ error: "Property not found" });
      return;
    }

    // Combine bookings and blockedDates into unavailable ranges
    const bookedRanges = property.bookings.map((b) => ({
      startDate: b.startDate,
      endDate: b.endDate,
    }));

    const blockedRanges = property.blockedDates || [];

    const unavailableDates = [...bookedRanges, ...blockedRanges];

    console.log("🏨 Property unavailable dates debug:", {
      propertyId: id,
      bookedRangesCount: bookedRanges.length,
      blockedRangesCount: blockedRanges.length,
      totalUnavailable: unavailableDates.length,
      sampleBookedRange: bookedRanges[0] || null,
      sampleBlockedRange: blockedRanges[0] || null
    });

    // Calculate review statistics
    const totalReviews = property.reviews.length;
    const averageRating = totalReviews > 0
      ? property.reviews.reduce((sum, review) => sum + review.rating, 0) / totalReviews
      : 0;

    // Clean response: remove internal bookings, send only needed data
    const response = {
      ...property,
      unavailableDates, // for calendar
      averageRating: Math.round(averageRating * 10) / 10, // Round to 1 decimal
      totalReviews,
    };

    res.status(200).json({ property: response });
    return;
  } catch (error) {
    console.error("Error fetching property:", error);
    res.status(500).json({ error: "Failed to fetch property" });
  }
};

// Cancel a booking
export const cancelBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, userId } = req.body;

  console.log("🔄 Cancel booking request received:", { bookingId, userId });

  try {
    if (!bookingId || !userId) {
      console.log("❌ Missing required fields:", { bookingId, userId });
      res.status(400).json({ error: "Booking ID and User ID are required" });
      return;
    }

    // Find the booking
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the user
    if (booking.userId !== userId) {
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
          reason: "Booking cancelled by guest",
        },
      });

      // Notify user about refund
      await prisma.notification.create({
        data: {
          message: `Refund initiated for cancelled booking of ${booking.property.title}. Amount: ${updatedBooking.property.currency || "USD"} ${booking.totalAmount.toFixed(2)}`,
          type: "UPDATE",
          read: false,
          userId: booking.userId,
        },
      });
    }

    // Create notification for host
    await prisma.notification.create({
      data: {
        message: `Booking cancelled for ${booking.property.title} from ${booking.startDate.toLocaleDateString('en-GB')} to ${booking.endDate.toLocaleDateString('en-GB')}`,
        type: "BOOKING",
        read: false,
        userId: booking.property.hostId,
      },
    });

    console.log("✅ Booking cancelled successfully:", updatedBooking.id);
    res.status(200).json({
      message: "Booking cancelled successfully",
      booking: updatedBooking
    });
  } catch (error) {
    console.error("❌ Error cancelling booking:", error);
    res.status(500).json({ error: "Failed to cancel booking" });
  }
};

// Delete a booking (for cancelled or past bookings)
export const deleteBooking = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { bookingId, userId } = req.body;

  console.log("🗑️ Delete booking request received:", { bookingId, userId });

  try {
    if (!bookingId || !userId) {
      console.log("❌ Missing required fields:", { bookingId, userId });
      res.status(400).json({ error: "Booking ID and User ID are required" });
      return;
    }

    // Find the booking
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Check if the booking belongs to the user
    if (booking.userId !== userId) {
      res.status(403).json({ error: "Unauthorized to delete this booking" });
      return;
    }

    // Check if booking can be deleted (cancelled or past)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(booking.endDate);
    endDate.setHours(0, 0, 0, 0);

    const canDelete = booking.status === "CANCELLED" || endDate < today;

    if (!canDelete) {
      res.status(400).json({
        error: "Can only delete cancelled bookings or bookings that have already ended"
      });
      return;
    }

    // Delete associated payments first
    await prisma.payment.deleteMany({
      where: { bookingId },
    });

    // Delete the booking
    await prisma.booking.delete({
      where: { id: bookingId },
    });

    console.log("✅ Booking deleted successfully:", bookingId);
    res.status(200).json({
      message: "Booking deleted successfully"
    });
  } catch (error) {
    console.error("❌ Error deleting booking:", error);
    res.status(500).json({ error: "Failed to delete booking" });
  }
};

// Add property to favorites
export const addToFavorites = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { propertyId, userId } = req.body;

  console.log("❤️ Add to favorites request:", { propertyId, userId });

  try {
    if (!propertyId || !userId) {
      res.status(400).json({ error: "Property ID and User ID are required" });
      return;
    }

    // Check if property exists
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
    });

    if (!property) {
      res.status(404).json({ error: "Property not found" });
      return;
    }

    // Find or create user's favorites
    let userFavorites = await prisma.favorite.findFirst({
      where: { userId },
    });

    if (!userFavorites) {
      // Create new favorites record
      userFavorites = await prisma.favorite.create({
        data: {
          userId,
          propertyIds: [propertyId],
        },
      });
    } else {
      // Check if property is already in favorites
      if (userFavorites.propertyIds.includes(propertyId)) {
        res.status(400).json({ error: "Property already in favorites" });
        return;
      }

      // Add property to existing favorites
      userFavorites = await prisma.favorite.update({
        where: { id: userFavorites.id },
        data: {
          propertyIds: [...userFavorites.propertyIds, propertyId],
        },
      });
    }

    console.log("✅ Property added to favorites:", propertyId);
    res.status(200).json({
      message: "Property added to favorites",
      favorites: userFavorites
    });
  } catch (error) {
    console.error("❌ Error adding to favorites:", error);
    res.status(500).json({ error: "Failed to add to favorites" });
  }
};

// Remove property from favorites
export const removeFromFavorites = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { propertyId, userId } = req.body;

  console.log("💔 Remove from favorites request:", { propertyId, userId });

  try {
    if (!propertyId || !userId) {
      res.status(400).json({ error: "Property ID and User ID are required" });
      return;
    }

    // Find user's favorites
    const userFavorites = await prisma.favorite.findFirst({
      where: { userId },
    });

    if (!userFavorites) {
      res.status(404).json({ error: "No favorites found for user" });
      return;
    }

    // Check if property is in favorites
    if (!userFavorites.propertyIds.includes(propertyId)) {
      res.status(400).json({ error: "Property not in favorites" });
      return;
    }

    // Remove property from favorites
    const updatedFavorites = await prisma.favorite.update({
      where: { id: userFavorites.id },
      data: {
        propertyIds: userFavorites.propertyIds.filter(id => id !== propertyId),
      },
    });

    console.log("✅ Property removed from favorites:", propertyId);
    res.status(200).json({
      message: "Property removed from favorites",
      favorites: updatedFavorites
    });
  } catch (error) {
    console.error("❌ Error removing from favorites:", error);
    res.status(500).json({ error: "Failed to remove from favorites" });
  }
};

// Get user's favorite properties
export const getUserFavorites = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId } = req.body;

  console.log("📋 Get user favorites request:", { userId });

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    // Find user's favorites
    const userFavorites = await prisma.favorite.findFirst({
      where: { userId },
    });

    if (!userFavorites || userFavorites.propertyIds.length === 0) {
      res.status(200).json({ favorites: [] });
      return;
    }

    // Get the actual property details
    const favoriteProperties = await prisma.property.findMany({
      where: {
        id: { in: userFavorites.propertyIds },
      },
      include: {
        host: {
          select: {
            id: true,
            name: true,
            email: true,
            photoURL: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    console.log("✅ Retrieved user favorites:", favoriteProperties.length);
    res.status(200).json({ favorites: favoriteProperties });
  } catch (error) {
    console.error("❌ Error getting favorites:", error);
    res.status(500).json({ error: "Failed to get favorites" });
  }
};

// Check if property is in user's favorites
export const checkFavoriteStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { propertyId, userId } = req.body;

  try {
    if (!propertyId || !userId) {
      res.status(400).json({ error: "Property ID and User ID are required" });
      return;
    }

    // Find user's favorites
    const userFavorites = await prisma.favorite.findFirst({
      where: { userId },
    });

    const isFavorite = userFavorites ? userFavorites.propertyIds.includes(propertyId) : false;

    res.status(200).json({ isFavorite });
  } catch (error) {
    console.error("❌ Error checking favorite status:", error);
    res.status(500).json({ error: "Failed to check favorite status" });
  }
};

// Get user notifications with pagination
export const getUserNotifications = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId, page = 1, limit = 20 } = req.body;

  console.log("🔔 Get user notifications request:", { userId, page, limit });

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Get total count for pagination
    const total = await prisma.notification.count({
      where: { userId },
    });

    // Get notifications with pagination
    const notifications = await prisma.notification.findMany({
      where: { userId },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: limitNum,
    });

    const hasMore = skip + notifications.length < total;

    console.log("✅ Retrieved notifications:", {
      count: notifications.length,
      total,
      hasMore,
      page: pageNum
    });

    res.status(200).json({
      notifications,
      hasMore,
      total,
      page: pageNum,
      limit: limitNum,
    });
  } catch (error) {
    console.error("❌ Error getting notifications:", error);
    res.status(500).json({ error: "Failed to get notifications" });
  }
};

// Get unread notification count
export const getUnreadNotificationCount = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId } = req.body;

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    const unreadCount = await prisma.notification.count({
      where: {
        userId,
        read: false,
      },
    });

    res.status(200).json({ unreadCount });
  } catch (error) {
    console.error("❌ Error getting unread count:", error);
    res.status(500).json({ error: "Failed to get unread count" });
  }
};

// Mark notification as read
export const markNotificationAsRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { notificationId, userId } = req.body;

  console.log("📖 Mark notification as read:", { notificationId, userId });

  try {
    if (!notificationId || !userId) {
      res.status(400).json({ error: "Notification ID and User ID are required" });
      return;
    }

    // Verify notification belongs to user
    const notification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
      },
    });

    if (!notification) {
      res.status(404).json({ error: "Notification not found" });
      return;
    }

    // Mark as read
    const updatedNotification = await prisma.notification.update({
      where: { id: notificationId },
      data: { read: true },
    });

    console.log("✅ Notification marked as read:", notificationId);
    res.status(200).json({
      message: "Notification marked as read",
      notification: updatedNotification,
    });
  } catch (error) {
    console.error("❌ Error marking notification as read:", error);
    res.status(500).json({ error: "Failed to mark notification as read" });
  }
};

// Mark all notifications as read
export const markAllNotificationsAsRead = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { userId } = req.body;

  console.log("📖 Mark all notifications as read:", { userId });

  try {
    if (!userId) {
      res.status(400).json({ error: "User ID is required" });
      return;
    }

    // Mark all user's notifications as read
    const result = await prisma.notification.updateMany({
      where: {
        userId,
        read: false,
      },
      data: { read: true },
    });

    console.log("✅ All notifications marked as read:", result.count);
    res.status(200).json({
      message: "All notifications marked as read",
      updatedCount: result.count,
    });
  } catch (error) {
    console.error("❌ Error marking all notifications as read:", error);
    res.status(500).json({ error: "Failed to mark all notifications as read" });
  }
};
// Add a review for a property
export const addReview = async (req: Request, res: Response): Promise<void> => {
  const { userId, propertyId, rating, comment } = req.body;

  console.log("⭐ Add review request:", { userId, propertyId, rating, comment });

  try {
    if (!userId || !propertyId || !rating) {
      res.status(400).json({ error: "User ID, property ID, and rating are required" });
      return;
    }

    if (rating < 1 || rating > 5) {
      res.status(400).json({ error: "Rating must be between 1 and 5" });
      return;
    }

    // Check if user can review this property (has completed booking)
    const completedBooking = await prisma.booking.findFirst({
      where: {
        userId,
        propertyId,
        status: "COMPLETED",
        endDate: {
          lt: new Date(), // Booking end date is in the past
        },
      },
    });

    if (!completedBooking) {
      res.status(403).json({
        error: "You can only review properties you have stayed at"
      });
      return;
    }

    // Check if user has already reviewed this property
    const existingReview = await prisma.review.findFirst({
      where: {
        userId,
        propertyId,
      },
    });

    if (existingReview) {
      res.status(400).json({
        error: "You have already reviewed this property"
      });
      return;
    }

    // Create the review
    const review = await prisma.review.create({
      data: {
        userId,
        propertyId,
        rating,
        comment: comment || "",
      },
      include: {
        user: {
          select: {
            name: true,
            photoURL: true,
          },
        },
      },
    });

    // Get property details for notification
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { title: true, hostId: true },
    });

    // Create notification for host
    if (property) {
      await prisma.notification.create({
        data: {
          message: `New ${rating}-star review for ${property.title}${comment ? `: "${comment.substring(0, 50)}${comment.length > 50 ? '...' : ''}"` : ''}`,
          type: "REVIEW",
          read: false,
          userId: property.hostId,
        },
      });
    }

    console.log("✅ Review created successfully:", review.id);
    res.status(201).json(review);
  } catch (error) {
    console.error("❌ Error creating review:", error);
    res.status(500).json({ error: "Failed to create review" });
  }
};

// Get reviews for a property
export const getPropertyReviews = async (req: Request, res: Response): Promise<void> => {
  const { propertyId, page = 1, limit = 10 } = req.body;

  console.log("📖 Get property reviews request:", { propertyId, page, limit });

  try {
    if (!propertyId) {
      res.status(400).json({ error: "Property ID is required" });
      return;
    }

    const skip = (page - 1) * limit;

    // Get reviews with pagination
    const reviews = await prisma.review.findMany({
      where: { propertyId },
      include: {
        user: {
          select: {
            name: true,
            photoURL: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: limit,
    });

    // Get total count for pagination
    const totalReviews = await prisma.review.count({
      where: { propertyId },
    });

    // Calculate average rating
    const ratingStats = await prisma.review.aggregate({
      where: { propertyId },
      _avg: {
        rating: true,
      },
      _count: {
        rating: true,
      },
    });

    const hasMore = skip + reviews.length < totalReviews;

    console.log("✅ Reviews fetched successfully:", {
      count: reviews.length,
      total: totalReviews,
      averageRating: ratingStats._avg.rating,
    });

    res.status(200).json({
      reviews,
      hasMore,
      total: totalReviews,
      page,
      limit,
      averageRating: ratingStats._avg.rating || 0,
      totalRatings: ratingStats._count.rating || 0,
    });
  } catch (error) {
    console.error("❌ Error fetching reviews:", error);
    res.status(500).json({ error: "Failed to fetch reviews" });
  }
};

// Check if user can review a property
export const canReviewProperty = async (req: Request, res: Response): Promise<void> => {
  const { userId, propertyId } = req.body;

  console.log("🔍 Check can review property:", { userId, propertyId });

  try {
    if (!userId || !propertyId) {
      res.status(400).json({ error: "User ID and property ID are required" });
      return;
    }

    // First, let's check ALL bookings for this user and property
    const allBookings = await prisma.booking.findMany({
      where: {
        userId,
        propertyId,
      },
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
      },
    });

    console.log("📋 All bookings for user/property:", allBookings);

    // Check if user has completed booking for this property
    const completedBooking = await prisma.booking.findFirst({
      where: {
        userId,
        propertyId,
        status: "COMPLETED",
        endDate: {
          lt: new Date(), // Booking end date is in the past
        },
      },
    });

    console.log("✅ Completed booking found:", completedBooking);

    // Check if user has already reviewed this property
    const existingReview = await prisma.review.findFirst({
      where: {
        userId,
        propertyId,
      },
    });

    console.log("📝 Existing review found:", existingReview);

    const canReview = !!completedBooking && !existingReview;

    console.log("✅ Can review check result:", {
      hasCompletedBooking: !!completedBooking,
      hasExistingReview: !!existingReview,
      canReview,
      currentDate: new Date().toISOString(),
    });

    res.status(200).json({
      canReview,
      hasCompletedBooking: !!completedBooking,
      hasExistingReview: !!existingReview,
      debug: {
        allBookings,
        completedBooking,
        existingReview,
      },
    });
  } catch (error) {
    console.error("❌ Error checking review eligibility:", error);
    res.status(500).json({ error: "Failed to check review eligibility" });
  }
};


//  Create Razorpay order
export const createPaymentOrder = async (req: Request, res: Response): Promise<void> => {
  const { amount, currency = "INR", bookingId } = req.body;

  console.log("💳 Creating Razorpay order:", { amount, currency, bookingId });

  try {
    if (!amount || !bookingId) {
      res.status(400).json({ error: "Amount and booking ID are required" });
      return;
    }

    // Verify booking exists
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        property: {
          select: {
            title: true,
          },
        },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }

    // Create Razorpay order
    const options = {
      amount: Math.round(amount * 100), // Convert to paise (smallest currency unit)
      currency,
      receipt: `booking_${bookingId}`,
      notes: {
        bookingId,
        propertyTitle: booking.property.title,
      },
    };

    const order = await razorpay.orders.create(options);

    console.log("✅ Razorpay order created:", order.id);

    res.status(200).json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.error("❌ Error creating Razorpay order:", error);
    res.status(500).json({ error: "Failed to create payment order" });
  }
};

// Verify Razorpay payment
export const verifyPayment = async (req: Request, res: Response): Promise<void> => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    bookingId
  } = req.body;

  console.log("🔐 Verifying Razorpay payment:", {
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    bookingId
  });

  try {
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !bookingId) {
      res.status(400).json({ error: "Missing payment verification data" });
      return;
    }

    // Verify signature
    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update(body.toString())
      .digest("hex");

    const isAuthentic = expectedSignature === razorpay_signature;

    if (!isAuthentic) {
      console.log("❌ Payment signature verification failed");
      res.status(400).json({ error: "Payment verification failed" });
      return;
    }

    // Update booking status to PENDING (not auto-confirmed, host needs to accept)
    const updatedBooking = await prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "PENDING",
        updatedAt: new Date(),
      },
      include: {
        property: {
          select: {
            title: true,
            hostId: true,
          },
        },
      },
    });

    // Update payment record
    await prisma.payment.updateMany({
      where: { bookingId },
      data: {
        status: "SUCCESS",
        transactionDate: new Date(),
      },
    });

    // Create success notification for user
    await prisma.notification.create({
      data: {
        message: `Payment successful! Your booking request for ${updatedBooking.property.title} is pending host approval.`,
        type: "BOOKING",
        read: false,
        userId: updatedBooking.userId,
      },
    });

    // Create notification for host to review the booking
    await prisma.notification.create({
      data: {
        message: `New booking request with payment received for ${updatedBooking.property.title}. Please review and accept or reject.`,
        type: "BOOKING",
        read: false,
        userId: updatedBooking.property.hostId,
      },
    });

    console.log("✅ Payment verified, booking pending host approval:", bookingId);

    res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("❌ Error verifying payment:", error);
    res.status(500).json({ error: "Failed to verify payment" });
  }
};

// Handle payment failure
export const handlePaymentFailure = async (req: Request, res: Response): Promise<void> => {
  const { bookingId, error } = req.body;

  console.log("❌ Payment failed for booking:", bookingId, error);

  try {
    if (!bookingId) {
      res.status(400).json({ error: "Booking ID is required" });
      return;
    }

    // Update payment status to failed
    await prisma.payment.updateMany({
      where: { bookingId },
      data: {
        status: "FAILED",
        transactionDate: new Date(),
      },
    });

    // Keep booking as PENDING so user can retry payment
    // Or optionally cancel it after a certain time

    console.log("💔 Payment failure recorded for booking:", bookingId);

    res.status(200).json({
      message: "Payment failure recorded",
    });
  } catch (error) {
    console.error("❌ Error handling payment failure:", error);
    res.status(500).json({ error: "Failed to handle payment failure" });
  }
};