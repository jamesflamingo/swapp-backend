const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Service = require("../models/services");
const authMiddleware = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");
const cloudinary = require("../config/cloudinary.config");

// Upload image to Cloudinary
const uploadToCloudinary = async (fileBuffer, originalName) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "swapp/services",
        resource_type: "image",
      },
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      }
    );

    uploadStream.end(fileBuffer);
  });
};

// Delete image from Cloudinary
const deleteCloudinaryImage = async (publicId) => {
  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("Cloudinary deletion error:", error.message);
  }
};

// GET ALL SERVICES
router.get("/", async (req, res, next) => {
  try {
    const services = await Service.find().populate("owner", "name");

    return res.status(200).json(services);
  } catch (error) {
    return next(error);
  }
});

// GET SERVICE BY ID
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Service ID"
      });
    }

    const service = await Service.findById(id).populate("owner", "name");

    if (!service) {
      return res.status(404).json({
        message: "Service not found"
      });
    }

    return res.status(200).json(service);
  } catch (error) {
    return next(error);
  }
});

// UPLOAD SERVICE PHOTO
router.post("/:id/photo", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Please select an image"
      });
    }

    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Service ID"
      });
    }

    const service = await Service.findById(id);

    if (!service) {
      return res.status(404).json({
        message: "Service not found"
      });
    }

    if (service.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Service"
      });
    }

    uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);

    const previousImagePublicId = service.imagePublicId;

    service.imageUrl = uploadedImage.secure_url;
    service.imagePublicId = uploadedImage.public_id;

    await service.save();

    if (previousImagePublicId) {
      await deleteCloudinaryImage(previousImagePublicId);
    }

    return res.status(200).json({
      message: "Service photo uploaded successfully",
      service
    });
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// DELETE SERVICE PHOTO
router.delete("/:id/photo", authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Service ID"
      });
    }

    const service = await Service.findById(id);

    if (!service) {
      return res.status(404).json({
        message: "Service not found"
      });
    }

    if (service.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Service"
      });
    }

    const imagePublicId = service.imagePublicId;

    service.imageUrl = "";
    service.imagePublicId = "";

    await service.save();

    if (imagePublicId) {
      await deleteCloudinaryImage(imagePublicId);
    }

    return res.status(200).json({
      message: "Service photo deleted successfully",
      service
    });
  } catch (error) {
    return next(error);
  }
});

// CREATE SERVICE
router.post("/", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    const { title, description, category, type } = req.body;

    if (req.file) {
      uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);
    }

    const newService = await Service.create({
      title,
      description,
      category,
      type,
      imageUrl: uploadedImage?.secure_url || "",
      imagePublicId: uploadedImage?.public_id || "",
      owner: req.user.id
    });

    return res.status(201).json(newService);
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// UPDATE SERVICE
router.put("/:id", authMiddleware, upload.single("image"), async (req, res, next) => {
  let uploadedImage = null;

  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Service ID"
      });
    }

    const service = await Service.findById(id);

    if (!service) {
      return res.status(404).json({
        message: "Service not found"
      });
    }

    if (service.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to edit this Service"
      });
    }

    const { title, description, category, type } = req.body;

    if (title !== undefined) service.title = title;
    if (description !== undefined) service.description = description;
    if (category !== undefined) service.category = category;
    if (type !== undefined) service.type = type;

    if (req.file) {
      uploadedImage = await uploadToCloudinary(req.file.buffer, req.file.originalname);
      const previousImagePublicId = service.imagePublicId;
      service.imageUrl = uploadedImage.secure_url;
      service.imagePublicId = uploadedImage.public_id;
      
      if (previousImagePublicId) {
        await deleteCloudinaryImage(previousImagePublicId);
      }
    }

    const updatedService = await service.save();

    return res.status(200).json(updatedService);
  } catch (error) {
    if (uploadedImage?.public_id) {
      await deleteCloudinaryImage(uploadedImage.public_id);
    }

    return next(error);
  }
});

// DELETE SERVICE
router.delete("/:id", authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Service ID"
      });
    }

    const service = await Service.findById(id);

    if (!service) {
      return res.status(404).json({
        message: "Service not found"
      });
    }

    if (service.owner.toString() !== req.user.id) {
      return res.status(403).json({
        message: "You are not allowed to delete this Service"
      });
    }

    if (service.imagePublicId) {
      await deleteCloudinaryImage(service.imagePublicId);
    }

    await Service.findByIdAndDelete(id);

    return res.status(200).json({
      message: "Service deleted successfully"
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;