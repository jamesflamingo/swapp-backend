
const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Item = require("../models/item");
const Services = require("../models/services");
const Request = require("../models/Request");
const authMiddleware = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");
const cloudinary = require("../config/cloudinary.config");

const router = express.Router();

// UPLOAD IMAGE TO CLOUDINARY
const uploadToCloudinary = (fileBuffer) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "swapp/profiles",
        resource_type: "image",
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );

    uploadStream.end(fileBuffer);
  });
};

// DELETE IMAGE FROM CLOUDINARY
const deleteCloudinaryImage = async (publicId) => {
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("Cloudinary deletion error:", error.message);
  }
};

// GET MY PROFILE
router.get("/me", authMiddleware, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("-password");

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
});

// UPDATE MY PROFILE
router.put("/me", authMiddleware, async (req, res, next) => {
  try {
    const { name, email, bio, location } = req.body;

    const updates = {};

    if (name !== undefined) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (bio !== undefined) updates.bio = bio;
    if (location !== undefined) updates.location = location;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "No fields provided to update",
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      updates,
      {
        new: true,
        runValidators: true,
      }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    return res.status(200).json({
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        message: "Email already in use",
      });
    }

    return next(error);
  }
});

// UPLOAD OR REPLACE PROFILE PHOTO
router.post(
  "/me/photo",
  authMiddleware,
  upload.single("image"),
  async (req, res, next) => {
    let uploadedImage = null;

    try {
      if (!req.file) {
        return res.status(400).json({
          message: "Please select an image",
        });
      }

      const user = await User.findById(req.user.id);

      if (!user) {
        return res.status(404).json({
          message: "User not found",
        });
      }

      uploadedImage = await uploadToCloudinary(req.file.buffer);

      const previousImagePublicId = user.profileImagePublicId;

      user.profileImageUrl = uploadedImage.secure_url;
      user.profileImagePublicId = uploadedImage.public_id;

      await user.save();

      if (previousImagePublicId) {
        await deleteCloudinaryImage(previousImagePublicId);
      }

      return res.status(200).json({
        message: "Profile photo uploaded successfully",
        user: await User.findById(user._id).select("-password"),
      });
    } catch (error) {
      if (uploadedImage?.public_id) {
        await deleteCloudinaryImage(uploadedImage.public_id);
      }

      return next(error);
    }
  }
);

// DELETE PROFILE PHOTO
router.delete("/me/photo", authMiddleware, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const imagePublicId = user.profileImagePublicId;

    user.profileImageUrl = "";
    user.profileImagePublicId = "";

    await user.save();

    if (imagePublicId) {
      await deleteCloudinaryImage(imagePublicId);
    }

    return res.status(200).json({
      message: "Profile photo deleted successfully",
      user: await User.findById(user._id).select("-password"),
    });
  } catch (error) {
    return next(error);
  }
});

// GET PUBLIC USER PROFILE
router.get("/:userId", async (req, res, next) => {
  try {
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        message: "Invalid User ID",
      });
    }

    const user = await User.findById(userId)
      .select("name bio location profileImageUrl createdAt");

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const [items, services] = await Promise.all([
      Item.find({ owner: userId })
        .select("title description category type condition imageUrl createdAt")
        .sort({ createdAt: -1 }),

      Services.find({ owner: userId })
        .select("title description category type createdAt")
        .sort({ createdAt: -1 }),
    ]);

    return res.status(200).json({
      user,
      items,
      services,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE MY ACCOUNT
router.delete("/me", authMiddleware, async (req, res, next) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    await Item.deleteMany({ owner: userId });
    await Services.deleteMany({ owner: userId });
    await Request.deleteMany({ owner: userId });

    if (user.profileImagePublicId) {
      await deleteCloudinaryImage(user.profileImagePublicId);
    }

    await User.findByIdAndDelete(userId);

    return res.status(200).json({
      message: "Account and associated content deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
