import { prisma } from "../utils/prismaClient.ts";
import { Role } from "@prisma/client";
import cloudinary from "../utils/cloudinary.ts";
import { Request, Response } from "express";

// Create a new User (GUEST)
export const createGuest = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.body.user) {
      res.status(400).json({ message: "User data is required" });
      return;
    }
    let user = JSON.parse(req.body.user);

    // Find if user exists in DB
    const checkUser = await prisma.user.findUnique({
      where: {
        email: user?.email,
      },
    });

    if (checkUser) {
      // Check if the existing user is a HOST
      if (checkUser.role === "HOST") {
        res.status(400).json({
          message:
            "User is already registered as a Host. Please sign in as a Host or use a different email.",
        });
        return;
      }
      // If user is already a GUEST, return the existing user
      res.status(200).send({ user: checkUser });
      return;
    }

    // If image is uploaded
    if (req?.file) {
      cloudinary.uploader.upload(req.file.path, async function (err, result) {
        if (err) {
          console.log(err);
          return res.status(500).json({
            message: "Something went wrong! Please try again.",
          });
        }
        // Create a user in DB
        const createdUser = await prisma.user.create({
          data: {
            firebaseUID: user?.uid,
            email: user?.email,
            name: user?.name || "",
            photoURL: result?.secure_url,
            role: Role.GUEST, // Explicitly set role
          },
        });
        res.status(200).send({ user: createdUser });
      });
    } else {
      // Create a user in DB with Google image
      const createdUser = await prisma.user.create({
        data: {
          firebaseUID: user?.uid,
          email: user?.email,
          name: user?.name || "",
          photoURL: user?.image,
          role: Role.GUEST, // Explicitly set role
        },
      });
      res.status(200).send({ user: createdUser });
    }
  } catch (err) {
    console.log(err);
    res.status(500).send({ data: "Something went wrong." });
  }
};

// Create a new User (HOST)
export const createHost = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.body.user) {
      res.status(400).json({ message: "User data is required" });
      return;
    }
    let user = JSON.parse(req.body.user);

    // Find if user exists in DB
    const checkUser = await prisma.user.findUnique({
      where: {
        email: user.email,
      },
    });

    if (checkUser) {
      // Check if the existing user is a GUEST
      if (checkUser.role === "GUEST") {
        res.status(400).json({
          message:
            "User is already registered as a Guest. Please sign in as a Guest or use a different email.",
        });
        return;
      }
      // If user is already a HOST, return the existing user
      res.status(200).send({ user: checkUser });
      return;
    }

    // If image is uploaded
    if (req?.file) {
      cloudinary.uploader.upload(req.file.path, async function (err, result) {
        if (err) {
          console.log(err);
          return res.status(500).json({
            message: "Something went wrong! Please try again.",
          });
        }
        // Create a user in DB
        const createdUser = await prisma.user.create({
          data: {
            firebaseUID: user?.uid,
            email: user?.email,
            name: user?.name || "",
            photoURL: result?.secure_url,
            role: Role.HOST, // Explicitly set role
          },
        });
        res.status(200).send({ user: createdUser });
      });
    } else {
      // Create a user in DB with Google image
      const createdUser = await prisma.user.create({
        data: {
          firebaseUID: user?.uid,
          email: user?.email,
          name: user?.name || "",
          photoURL: user?.image,
          role: Role.HOST, // Explicitly set role
        },
      });
      res.status(200).send({ user: createdUser });
    }
  } catch (err) {
    console.log(err);
    res.status(500).send({ data: "Something went wrong." });
  }
};

// Get Current User from DB
export const getCurrentUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // Get user info from request.
    const user = req.body?.user;

    // Get the user from DB
    const userInDB = await prisma.user.findUnique({
      where: {
        email: user?.email,
      },
    });

    // If user not present in DB
    if (!userInDB) {
      res.status(404).send({ data: "User does not exist." });
      return;
    }

    res.status(200).send({ user: userInDB });
    return;
  } catch (err) {
    console.log(err);
    res.status(500).send({ data: "Something went wrong." });
    return;
  }
};

// Get User information
export const getUserProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // Get user info from request.
    const firebaseUID = req.body?.firebaseUID;

    // Get the user from DB
    const userInDB = await prisma.user.findUnique({
      where: {
        firebaseUID: firebaseUID,
      },
      select: {
        name: true,
        firebaseUID: true,
        createdAt: true,
        photoURL: true,
      },
    });

    // If user not present in DB
    if (!userInDB) {
      res.status(404).send({ data: "User does not exist." });
      return;
    }

    // sending user
    res.status(200).send({ user: userInDB });
    return;
  } catch (err) {
    console.log(err);
    res.status(500).send({ data: "Something went wrong." });
    return;
  }
};

// Update the User details - image, name, bio, firebaseUID updateable0
export const updateUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // If image is uploaded
    if (req?.file) {
      cloudinary.uploader.upload(req.file.path, async function (err, result) {
        if (err) {
          console.log(err);
          return res.status(500).json({
            message: "Something went wrong! Please try again.",
          });
        }
        // If image upload was successful
        else {
          // Get user from request.
          const updatedUser = JSON.parse(req.body?.updatedUser);

          //Find if user exists in DB
          const checkUser = await prisma.user.findUnique({
            where: {
              id: req?.body?.userId,
            },
          });

          if (!checkUser) {
            // Send an error
            return res.status(404).send({ data: "User Not found" });
          } else {
            // Send the user in the DB
            const user = await prisma.user.update({
              where: {
                id: req?.body?.userId,
              },
              data: {
                name: updatedUser?.name,
                photoURL: result?.secure_url,
              },
            });
            return res.status(200).send({ user: user });
          }
        }
      });
    }
    // If image is not uploaded / google image used.
    else {
      // Get user from request.
      const updatedUser = JSON.parse(req.body?.updatedUser);

      //Find if user exists in DB
      const checkUser = await prisma.user.findUnique({
        where: {
          id: req?.body?.userId,
        },
      });

      if (!checkUser) {
        // Send an error
        res.status(404).send({ data: "User Not found" });
        return;
      } else {
        // Send the user in the DB
        const user = await prisma.user.update({
          where: {
            id: req?.body?.userId,
          },
          data: {
            name: updatedUser?.name,
          },
        });

        res.status(200).send({ user: user });
        return;
      }
    }
  } catch (err) {
    console.log(err);
    res.status(500).send({ data: "Something went wrong." });
    return;
  }
};

// Delete the user & any teams + leagues created by the user.
export const deleteUser = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = req?.body?.userId;

    // Find the user along with teams and leagues
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      res.status(404).send({ data: "User not found." });
      return;
    }

    // Delete the user
    await prisma.user.delete({ where: { id: user.id } });

    res
      .status(200)
      .send({ data: "User and related data deleted successfully." });
    return;
  } catch (err) {
    console.error("Error deleting user:", err);
    res.status(500).send({ data: "Something went wrong." });
  }
};
