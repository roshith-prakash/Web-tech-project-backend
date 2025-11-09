import type { Request, Response } from "express";
import { prisma } from "../utils/prismaClient.ts";

// Create a refund for a cancelled booking
export const createRefund = async (
    req: Request,
    res: Response
): Promise<void> => {
    const { bookingId, userId, reason } = req.body;

    console.log("💰 Creating refund:", { bookingId, userId, reason });

    try {
        if (!bookingId || !userId) {
            res.status(400).json({ error: "Booking ID and User ID are required" });
            return;
        }

        // Find the booking
        const booking = await prisma.booking.findUnique({
            where: { id: bookingId },
            include: {
                payment: true,
                property: {
                    select: {
                        title: true,
                        currency: true,
                    },
                },
                refund: true,
            },
        });

        if (!booking) {
            res.status(404).json({ error: "Booking not found" });
            return;
        }

        // Check if booking belongs to user
        if (booking.userId !== userId) {
            res.status(403).json({ error: "Unauthorized to request refund for this booking" });
            return;
        }

        // Check if booking is cancelled
        if (booking.status !== "CANCELLED") {
            res.status(400).json({
                error: "Refund can only be requested for cancelled bookings"
            });
            return;
        }

        // Check if payment was successful
        if (!booking.payment || booking.payment.status !== "SUCCESS") {
            res.status(400).json({
                error: "No successful payment found for this booking"
            });
            return;
        }

        // Check if refund already exists
        if (booking.refund) {
            res.status(400).json({
                error: "Refund already exists for this booking",
                refund: booking.refund
            });
            return;
        }

        // Create refund
        const refund = await prisma.refund.create({
            data: {
                bookingId,
                userId,
                amount: booking.totalAmount,
                status: "PENDING",
                reason: reason || "Booking cancelled",
            },
            include: {
                booking: {
                    include: {
                        property: {
                            select: {
                                title: true,
                                currency: true,
                            },
                        },
                    },
                },
            },
        });

        // Create notification for user
        await prisma.notification.create({
            data: {
                message: `Refund request created for ${booking.property.title}. Amount: ${booking.property.currency || "USD"} ${booking.totalAmount.toFixed(2)}`,
                type: "UPDATE",
                read: false,
                userId,
            },
        });

        console.log("✅ Refund created successfully:", refund.id);

        res.status(201).json({
            message: "Refund request created successfully",
            refund,
        });
    } catch (error) {
        console.error("❌ Error creating refund:", error);
        res.status(500).json({ error: "Failed to create refund" });
    }
};

// Get user's refunds
export const getUserRefunds = async (
    req: Request,
    res: Response
): Promise<void> => {
    const { userId, page = 1, limit = 20 } = req.body;

    console.log("📋 Fetching user refunds:", { userId, page, limit });

    try {
        if (!userId) {
            res.status(400).json({ error: "User ID is required" });
            return;
        }

        const pageNum = parseInt(page as string);
        const limitNum = parseInt(limit as string);
        const skip = (pageNum - 1) * limitNum;

        // Get total count
        const total = await prisma.refund.count({
            where: { userId },
        });

        // Get refunds
        const refunds = await prisma.refund.findMany({
            where: { userId },
            include: {
                booking: {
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
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
            skip,
            take: limitNum,
        });

        const hasMore = skip + refunds.length < total;

        console.log("✅ Fetched refunds:", refunds.length);

        res.status(200).json({
            refunds,
            hasMore,
            total,
            page: pageNum,
            limit: limitNum,
        });
    } catch (error) {
        console.error("❌ Error fetching refunds:", error);
        res.status(500).json({ error: "Failed to fetch refunds" });
    }
};

// Get all refunds (admin only)
export const getAllRefunds = async (
    req: Request,
    res: Response
): Promise<void> => {
    const { adminId, page = 1, limit = 20, status } = req.body;

    console.log("📋 Fetching all refunds (admin):", { adminId, page, limit, status });

    try {
        if (!adminId) {
            res.status(400).json({ error: "Admin ID is required" });
            return;
        }

        // Verify admin
        const admin = await prisma.user.findUnique({
            where: { id: adminId },
        });

        if (!admin || admin.role !== "ADMIN") {
            res.status(403).json({ error: "Unauthorized: Admin access required" });
            return;
        }

        const pageNum = parseInt(page as string);
        const limitNum = parseInt(limit as string);
        const skip = (pageNum - 1) * limitNum;

        // Build filter
        const where: any = {};
        if (status) where.status = status;

        // Get total count
        const total = await prisma.refund.count({ where });

        // Get refunds
        const refunds = await prisma.refund.findMany({
            where,
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
                booking: {
                    include: {
                        property: {
                            select: {
                                id: true,
                                title: true,
                                location: true,
                                currency: true,
                            },
                        },
                    },
                },
            },
            orderBy: [
                { status: "asc" }, // Pending first
                { createdAt: "desc" },
            ],
            skip,
            take: limitNum,
        });

        const hasMore = skip + refunds.length < total;

        console.log("✅ Fetched all refunds:", refunds.length);

        res.status(200).json({
            refunds,
            hasMore,
            total,
            page: pageNum,
            limit: limitNum,
        });
    } catch (error) {
        console.error("❌ Error fetching all refunds:", error);
        res.status(500).json({ error: "Failed to fetch refunds" });
    }
};

// Update refund status (admin only)
export const updateRefundStatus = async (
    req: Request,
    res: Response
): Promise<void> => {
    const { adminId, refundId, status, adminNotes, transactionId } = req.body;

    console.log("🔄 Updating refund status:", { adminId, refundId, status });

    try {
        if (!adminId || !refundId || !status) {
            res.status(400).json({ error: "Admin ID, Refund ID, and status are required" });
            return;
        }

        // Verify admin
        const admin = await prisma.user.findUnique({
            where: { id: adminId },
        });

        if (!admin || admin.role !== "ADMIN") {
            res.status(403).json({ error: "Unauthorized: Admin access required" });
            return;
        }

        // Validate status
        const validStatuses = ["PENDING", "PROCESSING", "COMPLETED", "FAILED"];
        if (!validStatuses.includes(status)) {
            res.status(400).json({ error: "Invalid refund status" });
            return;
        }

        const updateData: any = {
            status,
            updatedAt: new Date(),
        };

        if (adminNotes) updateData.adminNotes = adminNotes;
        if (transactionId) updateData.transactionId = transactionId;

        if (status === "PROCESSING") {
            updateData.processedAt = new Date();
        }

        if (status === "COMPLETED") {
            updateData.completedAt = new Date();
            if (!updateData.processedAt) {
                updateData.processedAt = new Date();
            }
        }

        // Update refund
        const refund = await prisma.refund.update({
            where: { id: refundId },
            data: updateData,
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
                booking: {
                    include: {
                        property: {
                            select: {
                                title: true,
                                currency: true,
                            },
                        },
                    },
                },
            },
        });

        // Create notification for user
        let notificationMessage = "";
        if (status === "PROCESSING") {
            notificationMessage = `Your refund for ${refund.booking.property.title} is being processed.`;
        } else if (status === "COMPLETED") {
            notificationMessage = `Your refund of ${refund.booking.property.currency || "USD"} ${refund.amount.toFixed(2)} for ${refund.booking.property.title} has been completed!`;
        } else if (status === "FAILED") {
            notificationMessage = `Your refund request for ${refund.booking.property.title} has failed. Please contact support.`;
        }

        if (notificationMessage) {
            await prisma.notification.create({
                data: {
                    message: notificationMessage,
                    type: "UPDATE",
                    read: false,
                    userId: refund.userId,
                },
            });
        }

        console.log("✅ Refund status updated:", refund.id);

        res.status(200).json({
            message: "Refund status updated successfully",
            refund,
        });
    } catch (error) {
        console.error("❌ Error updating refund status:", error);
        res.status(500).json({ error: "Failed to update refund status" });
    }
};

// Get refund statistics (admin only)
export const getRefundStats = async (
    req: Request,
    res: Response
): Promise<void> => {
    const { adminId } = req.body;

    try {
        if (!adminId) {
            res.status(400).json({ error: "Admin ID is required" });
            return;
        }

        // Verify admin
        const admin = await prisma.user.findUnique({
            where: { id: adminId },
        });

        if (!admin || admin.role !== "ADMIN") {
            res.status(403).json({ error: "Unauthorized: Admin access required" });
            return;
        }

        const [total, pending, processing, completed, failed] = await Promise.all([
            prisma.refund.count(),
            prisma.refund.count({ where: { status: "PENDING" } }),
            prisma.refund.count({ where: { status: "PROCESSING" } }),
            prisma.refund.count({ where: { status: "COMPLETED" } }),
            prisma.refund.count({ where: { status: "FAILED" } }),
        ]);

        // Calculate total refund amount
        const refunds = await prisma.refund.findMany({
            where: { status: "COMPLETED" },
            select: { amount: true },
        });

        const totalRefundAmount = refunds.reduce((sum, r) => sum + r.amount, 0);

        res.status(200).json({
            total,
            byStatus: {
                pending,
                processing,
                completed,
                failed,
            },
            totalRefundAmount,
        });
    } catch (error) {
        console.error("❌ Error fetching refund stats:", error);
        res.status(500).json({ error: "Failed to fetch refund statistics" });
    }
};
