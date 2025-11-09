import {
    createRefund,
    getUserRefunds,
    getAllRefunds,
    updateRefundStatus,
    getRefundStats,
} from "../controllers/refund.controller.ts";
import { Router } from "express";

// Create a router
const router = Router();

// Default route to check if refund routes are accessible
router.get("/", (_, res) => {
    res.status(200).send({ data: "Refund Route" });
});

// ---------------------------------------------------------------------

// REFUND ROUTES

// Create a refund request
router.post("/create-refund", createRefund);

// Get user's refunds
router.post("/get-user-refunds", getUserRefunds);

// Get all refunds (admin)
router.post("/get-all-refunds", getAllRefunds);

// Update refund status (admin)
router.post("/update-refund-status", updateRefundStatus);

// Get refund statistics (admin)
router.post("/get-refund-stats", getRefundStats);

// ---------------------------------------------------------------------

export default router;
