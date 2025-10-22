import upload from "../utils/multer.js";
import {
  createGuest,
  getCurrentUser,
  getUserProfile,
  updateUser,
  deleteUser,
  createHost,
} from "../controllers/auth.controller.ts";
import { Router } from "express";

// Create a router.
const router = Router();

// Default route to check if auth routes are accessible.
router.get("/", (_, res) => {
  res.status(200).send({ data: "Auth Route" });
});

// ---------------------------------------------------------------------

// USER ROUTES

// Create a new guest in the database.
router.post("/create-guest", upload.single("file"), createGuest);

// Create a new host in the database.
router.post("/create-host", upload.single("file"), createHost);

// Get the current user from the DB.
router.post("/get-current-user", getCurrentUser);

// Get the user information from the DB.
router.post("/get-user-info", getUserProfile);

// Update the user's details in the database.
router.post("/update-user", upload.single("file"), updateUser);

// Delete the user data from the database.
router.post("/delete-user", deleteUser);

// ---------------------------------------------------------------------

export default router;
