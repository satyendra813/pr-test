const mongoose = require("mongoose");
const multer = require("multer");
const { GridFSBucket } = require("mongodb");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const Note = require("../models/note.model");
const logger = require("../utils/logger");
const path = require("path");
const fs = require("fs");
const aiClient = require("../services/ai.client");

let bucket;
mongoose.connection.once("open", () => {
	bucket = new GridFSBucket(mongoose.connection.db, { bucketName: "uploads" });
	logger.info("GridFS Bucket initialized.");
});

const storage = multer.diskStorage({
	filename: function (req, file, cb) {
		const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
		cb(null, uniqueSuffix + "-" + file.originalname);
	},
});
const upload = multer({
	storage: storage,
	limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
	fileFilter: (req, file, cb) => {
		console.log(file, "file");
		const allowedTypes = [
			"application/pdf",
			"application/msword",
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			"text/plain",
			"image/jpeg",
			"image/png",
			"image/gif",
		];
		if (allowedTypes.includes(file.mimetype)) {
			cb(null, true);
		} else {
			cb(new Error("Invalid file type"), false);
		}
	},
}).single("file");

const uploadMultiple = multer({
	storage: storage,
	limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit per file
	fileFilter: (req, file, cb) => {
		const allowedTypes = [
			"application/pdf",
			"application/msword",
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			"text/plain",
			"image/jpeg",
			"image/png",
			"image/gif",
		];
		if (allowedTypes.includes(file.mimetype)) {
			cb(null, true);
		} else {
			cb(new Error("Invalid file type"), false);
		}
	},
}).array("files", 10); // Allow up to 10 files

const extractTextFromFile = async (buffer, mimetype) => {
	logger.info(`Extracting text from file of type: ${mimetype}`);
	try {
		if (mimetype.startsWith("image/") || mimetype === "application/pdf") {
			logger.info(`Sending image/pdf to AI service for text extraction.`);
			const base64Image = buffer.toString("base64");
			const extractedText = await aiClient.generateNoteFromImage(
				base64Image,
				mimetype
			);
			if (!extractedText) {
				logger.warn(
					"AI-based text extraction returned empty. Falling back to simple extraction for PDF."
				);
				return ""; // No fallback for images
			}
			return extractedText;
		}

		switch (mimetype) {
			case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
				const docxResult = await mammoth.extractRawText({ buffer });
				return docxResult.value;
			case "text/plain":
				return buffer.toString("utf-8");
			default:
				throw new Error("Unsupported file type for text extraction");
		}
	} catch (error) {
		logger.error({ message: "Text extraction failed", error: error.message });
		throw new Error("Failed to extract text from file");
	}
};

const uploadNote = async (req, res) => {
	logger.info(`File upload process started for user: ${req.userId}`);
	if (!req.file) {
		logger.warn(
			`File upload failed for user: ${req.userId}. No file provided.`
		);
		return res.status(400).json({ message: "No file uploaded" });
	}

	const { folder = "General" } = req.body;
	const filePath = req.file.path;
	const fileBuffer = fs.readFileSync(filePath);
	const uploadStream = bucket.openUploadStream(req.file.originalname, {
		metadata: {
			userId: req.userId,
			originalName: req.file.originalname,
			mimetype: req.file.mimetype,
		},
	});
	uploadStream.end(fileBuffer);

	uploadStream.on("finish", async () => {
		logger.info(`File stored in GridFS with id: ${uploadStream.id}`);
		try {
			const extractedText = await extractTextFromFile(
				fileBuffer,
				req.file.mimetype
			);
			if (!extractedText) {
				logger.warn("No text extracted from file.");
				return res
					.status(500)
					.json({ message: "No text extracted from file." });
			}
			const note = new Note({
				userId: req.userId,
				title: req.file.originalname.replace(/\.[^/.]+$/, ""),
				primaryLanguage: extractedText.primaryLanguage,
				englishNoteContent: extractedText.englishNoteContent,
				hindiNoteContent: extractedText.hindiNoteContent,
				fileId: uploadStream.id,
				fileName: req.file.originalname,
				fileType: req.file.mimetype,
				fileSize: req.file.size,
				folder: folder,
				tags: [],
			});
			await note.save();
			logger.info(
				`Note created from file for user: ${req.userId}, noteId: ${note._id}`
			);

			fs.unlink(filePath, (err) => {
				if (err)
					logger.error({
						message: "Failed to delete temp file",
						error: err.message,
					});
			});
			res
				.status(201)
				.json({ message: "File uploaded and processed successfully", note });
		} catch (error) {
			logger.error({
				message: `Note creation from file failed for user: ${req.userId}`,
				error: error.message,
			});

			fs.unlink(filePath, (err) => {
				if (err)
					logger.error({
						message: "Failed to delete temp file",
						error: err.message,
					});
			});
			res.status(500).json({ message: "Failed to process uploaded file" });
		}
	});

	uploadStream.on("error", (error) => {
		logger.error({
			message: `GridFS upload stream error for user: ${req.userId}`,
			error: error.message,
		});

		fs.unlink(filePath, (err) => {
			if (err)
				logger.error({
					message: "Failed to delete temp file",
					error: err.message,
				});
		});
		res.status(500).json({ message: "Failed to upload file" });
	});
};

const createManualNote = async (req, res) => {
	try {
		const {
			title,
			content,
			folder = "General",
			tags = [],
			englishNoteContent,
			hindiNoteContent,
			primaryLanguage,
		} = req.body;
		logger.info(`Creating manual note for user: ${req.userId}`);

		const hasContent = content || englishNoteContent || hindiNoteContent;
		if (!title || !hasContent) {
			logger.warn(
				`Manual note creation failed for user: ${req.userId}. Missing title or content.`
			);
			return res
				.status(400)
				.json({ message: "Title and content are required" });
		}

		let noteData = {
			userId: req.userId,
			title: title.trim(),
			folder,
			tags,
		};

		if (primaryLanguage) {
			noteData.primaryLanguage = primaryLanguage;
			noteData.englishNoteContent = englishNoteContent || "";
			noteData.hindiNoteContent = hindiNoteContent || "";

			if (
				primaryLanguage === "english" &&
				englishNoteContent &&
				!hindiNoteContent
			) {
				try {
					const hindiContent = await aiClient.convertLanguage(
						englishNoteContent.trim(),
						"english",
						"hindi"
					);
					if (hindiContent) {
						noteData.hindiNoteContent = hindiContent;
					}
				} catch (conversionError) {
					logger.error({
						message: "Failed to convert English to Hindi during note creation",
						error: conversionError.message,
					});
				}
			} else if (
				primaryLanguage === "hindi" &&
				hindiNoteContent &&
				!englishNoteContent
			) {
				try {
					const englishContent = await aiClient.convertLanguage(
						hindiNoteContent.trim(),
						"hindi",
						"english"
					);
					if (englishContent) {
						noteData.englishNoteContent = englishContent;
					}
				} catch (conversionError) {
					logger.error({
						message: "Failed to convert Hindi to English during note creation",
						error: conversionError.message,
					});
				}
			}
		} else {
			noteData.content = content.trim();
		}

		const note = new Note(noteData);
		await note.save();
		logger.info(
			`Manual note created successfully for user: ${req.userId}, noteId: ${note._id}`
		);
		res.status(201).json({ message: "Note created successfully", note });
	} catch (error) {
		logger.error({
			message: "Server error creating manual note",
			error: error.message,
		});
		res.status(500).json({ message: "Server error creating note" });
	}
};

const getAllNotes = async (req, res) => {
	try {
		const { page = 1, limit = 20, search, folder } = req.query;
		const query = { userId: req.userId };
		if (search) {
			query.$or = [
				{ title: { $regex: search, $options: "i" } },
				{ content: { $regex: search, $options: "i" } },
				{ englishNoteContent: { $regex: search, $options: "i" } },
				{ hindiNoteContent: { $regex: search, $options: "i" } },
				{ tags: { $in: [new RegExp(search, "i")] } },
			];
		}
		if (folder && folder !== "all") {
			query.folder = folder;
		}
		logger.info(
			`Fetching notes for user: ${req.userId} with query: ${JSON.stringify(
				query
			)}`
		);
		const notes = await Note.find(query)
			.sort({ createdAt: -1 })
			.limit(limit * 1)
			.skip((page - 1) * limit);
		const total = await Note.countDocuments(query);
		logger.info(`Found ${notes.length} notes for user: ${req.userId}.`);
		res.json({
			notes,
			totalPages: Math.ceil(total / limit),
			currentPage: parseInt(page),
			total,
		});
	} catch (error) {
		logger.error({
			message: `Error fetching notes for user: ${req.userId}`,
			error: error.message,
		});
		res.status(500).json({ message: "Server error fetching notes" });
	}
};

const getNoteById = async (req, res) => {
	try {
		logger.info(
			`Fetching note with id: ${req.params.id} for user: ${req.userId}`
		);
		const note = await Note.findOne({ _id: req.params.id, userId: req.userId });
		if (!note) {
			logger.warn(
				`Note not found with id: ${req.params.id} for user: ${req.userId}`
			);
			return res.status(404).json({ message: "Note not found" });
		}
		logger.info(`Successfully fetched note with id: ${req.params.id}`);
		res.json(note);
	} catch (error) {
		logger.error({
			message: `Error fetching note with id: ${req.params.id}`,
			error: error.message,
		});
		res.status(500).json({ message: "Server error fetching note" });
	}
};

const updateNote = async (req, res) => {
	try {
		const {
			title,
			content,
			folder,
			tags,
			englishNoteContent,
			hindiNoteContent,
			primaryLanguage,
		} = req.body;
		logger.info(
			`Updating note with id: ${req.params.id} for user: ${req.userId}`
		);
		if (!title || (!content && !englishNoteContent && !hindiNoteContent)) {
			logger.warn(
				`Note update failed for user: ${req.userId}. Missing title or content.`
			);
			return res
				.status(400)
				.json({ message: "Title and content are required" });
		}

		const existingNote = await Note.findOne({
			_id: req.params.id,
			userId: req.userId,
		});
		if (!existingNote) {
			logger.warn(
				`Note not found for update with id: ${req.params.id} for user: ${req.userId}`
			);
			return res.status(404).json({ message: "Note not found" });
		}

		let updateData = {
			title: title.trim(),
			folder,
			tags: tags || [],
		};

		if (existingNote.primaryLanguage) {
			if (primaryLanguage?.toLowerCase() === "hindi" && hindiNoteContent) {
				if (existingNote.hindiNoteContent.trim() !== hindiNoteContent.trim()) {
					updateData.hindiNoteContent = hindiNoteContent.trim();
					try {
						const englishContent = await aiClient.convertLanguage(
							hindiNoteContent.trim(),
							"hindi",
							"english"
						);
						if (englishContent) {
							updateData.englishNoteContent = englishContent;
						}
					} catch (conversionError) {
						logger.error({
							message: "Failed to convert Hindi to English",
							error: conversionError.message,
						});
					}
				}
			} else if (
				primaryLanguage?.toLowerCase() === "english" &&
				englishNoteContent
			) {
				if (
					existingNote.englishNoteContent.trim() !== englishNoteContent.trim()
				) {
					updateData.englishNoteContent = englishNoteContent.trim();

					try {
						const hindiContent = await aiClient.convertLanguage(
							englishNoteContent.trim(),
							"english",
							"hindi"
						);
						if (hindiContent) {
							updateData.hindiNoteContent = hindiContent;
						}
					} catch (conversionError) {
						logger.error({
							message: "Failed to convert English to Hindi",
							error: conversionError.message,
						});
					}
				}
			}
		} else {
			updateData.content = content.trim();
		}

		const note = await Note.findOneAndUpdate(
			{ _id: req.params.id, userId: req.userId },
			updateData,
			{ new: true }
		);

		logger.info(`Note updated successfully with id: ${req.params.id}`);
		res.json({ message: "Note updated successfully", note });
	} catch (error) {
		logger.error({
			message: `Error updating note with id: ${req.params.id}`,
			error: error.message,
		});
		res.status(500).json({ message: "Server error updating note" });
	}
};

const deleteNote = async (req, res) => {
	try {
		logger.info(
			`Deleting note with id: ${req.params.id} for user: ${req.userId}`
		);
		const note = await Note.findOne({ _id: req.params.id, userId: req.userId });
		if (!note) {
			logger.warn(
				`Note not found for deletion with id: ${req.params.id} for user: ${req.userId}`
			);
			return res.status(404).json({ message: "Note not found" });
		}

		if (note.fileId) {
			try {
				await bucket.delete(note.fileId);
				logger.info(
					`Associated file deleted from GridFS with id: ${note.fileId}`
				);
			} catch (fileError) {
				logger.error({
					message: "GridFS file deletion error",
					error: fileError.message,
				});
			}
		}

		if (note.fileIds && note.fileIds.length > 0) {
			for (const fileId of note.fileIds) {
				try {
					await bucket.delete(fileId);
					logger.info(`Associated file deleted from GridFS with id: ${fileId}`);
				} catch (fileError) {
					logger.error({
						message: `GridFS file deletion error for fileId: ${fileId}`,
						error: fileError.message,
					});
				}
			}
		}

		await Note.findByIdAndDelete(req.params.id);
		logger.info(`Note deleted successfully with id: ${req.params.id}`);
		res.json({ message: "Note deleted successfully" });
	} catch (error) {
		logger.error({
			message: `Error deleting note with id: ${req.params.id}`,
			error: error.message,
		});
		res.status(500).json({ message: "Server error deleting note" });
	}
};

const downloadFile = async (req, res) => {
	try {
		const fileId = new mongoose.Types.ObjectId(req.params.fileId);
		logger.info(`Request to download file with id: ${fileId}`);
		const downloadStream = bucket.openDownloadStream(fileId);
		downloadStream.on("error", (error) => {
			logger.error({
				message: `File download error, fileId: ${fileId}`,
				error: error.message,
			});
			res.status(404).json({ message: "File not found" });
		});
		downloadStream.pipe(res);
	} catch (error) {
		logger.error({
			message: `File download handler error`,
			error: error.message,
		});
		res.status(500).json({ message: "Server error downloading file" });
	}
};

const uploadMultipleNotes = async (req, res) => {
	logger.info(`Multiple file upload process started for user: ${req.userId}`);
	if (!req.files || req.files.length === 0) {
		logger.warn(
			`Multiple file upload failed for user: ${req.userId}. No files provided.`
		);
		return res.status(400).json({ message: "No files uploaded" });
	}

	const { folder = "General" } = req.body;
	const files = Array.isArray(req.files) ? req.files : [req.files];

	const fileOrder = req.body.fileOrder
		? Array.isArray(req.body.fileOrder)
			? req.body.fileOrder
			: [req.body.fileOrder]
		: Array.from({ length: files.length }, (_, i) => i.toString());

	try {
		let combinedContent = "";
		let combinedTitle = "";
		let fileIds = [];
		let fileNames = [];
		let totalFileSize = 0;
		let primaryLanguage = "english"; // Default language

		const sortedFiles = files
			.map((file, index) => ({
				file,
				order: parseInt(fileOrder[index] || index),
			}))
			.sort((a, b) => a.order - b.order);

		for (let i = 0; i < sortedFiles.length; i++) {
			const { file } = sortedFiles[i];
			const filePath = file.path;
			const fileBuffer = fs.readFileSync(filePath);

			const uploadStream = bucket.openUploadStream(file.originalname, {
				metadata: {
					userId: req.userId,
					originalName: file.originalname,
					mimetype: file.mimetype,
					order: i, // Store order in metadata
				},
			});
			uploadStream.end(fileBuffer);

			await new Promise((resolve, reject) => {
				uploadStream.on("finish", () => {
					fileIds.push(uploadStream.id);
					fileNames.push(file.originalname);
					totalFileSize += file.size;
					resolve();
				});
				uploadStream.on("error", reject);
			});

			const extractedText = await extractTextFromFile(
				fileBuffer,
				file.mimetype
			);
			if (extractedText) {
				if (combinedContent) {
					combinedContent +=
						"\n\n--- File " + (i + 1) + ": " + file.originalname + " ---\n\n";
				} else {
					combinedContent +=
						"--- File " + (i + 1) + ": " + file.originalname + " ---\n\n";
				}

				if (typeof extractedText === "string") {
					combinedContent += extractedText;
				} else if (extractedText.englishNoteContent) {
					combinedContent += extractedText.englishNoteContent;
					if (extractedText.primaryLanguage) {
						primaryLanguage = extractedText.primaryLanguage;
					}
				} else if (extractedText.hindiNoteContent) {
					combinedContent += extractedText.hindiNoteContent;
					primaryLanguage = "hindi";
				}
			}

			fs.unlink(filePath, (err) => {
				if (err)
					logger.error({
						message: "Failed to delete temp file",
						error: err.message,
					});
			});
		}

		if (!combinedContent.trim()) {
			logger.warn("No text extracted from any of the uploaded files.");
			return res
				.status(500)
				.json({ message: "No text extracted from uploaded files." });
		}

		let englishNoteContent = "";
		let hindiNoteContent = "";

		if (primaryLanguage === "hindi") {
			hindiNoteContent = combinedContent;
			englishNoteContent = ""; // Empty but required field
		} else {
			englishNoteContent = combinedContent;
			hindiNoteContent = ""; // Empty but required field
		}

		const note = new Note({
			userId: req.userId,
			title:
				files.length === 1
					? files[0].originalname.replace(/\.[^/.]+$/, "")
					: `Combined Files (${files.length} files)`,
			primaryLanguage: primaryLanguage,
			englishNoteContent: englishNoteContent,
			hindiNoteContent: hindiNoteContent,
			content: combinedContent, // Fallback for backward compatibility
			fileIds: fileIds, // Store all file IDs in order
			fileNames: fileNames, // Store all file names in order
			fileType: "multiple",
			fileSize: totalFileSize,
			folder: folder,
			tags: [],
		});

		await note.save();
		logger.info(
			`Combined note created from ${files.length} files for user: ${req.userId}, noteId: ${note._id}`
		);

		res.status(201).json({
			message: `Files uploaded and combined into a single note successfully`,
			note,
			filesProcessed: files.length,
		});
	} catch (error) {
		logger.error({
			message: `Multiple file upload failed for user: ${req.userId}`,
			error: error.message,
		});

		if (req.files) {
			const files = Array.isArray(req.files) ? req.files : [req.files];
			files.forEach((file) => {
				fs.unlink(file.path, (err) => {
					if (err)
						logger.error({
							message: "Failed to delete temp file",
							error: err.message,
						});
				});
			});
		}

		res.status(500).json({ message: "Failed to process uploaded files" });
	}
};

module.exports = {
	upload,
	uploadMultiple,
	uploadNote,
	uploadMultipleNotes,
	createManualNote,
	getAllNotes,
	getNoteById,
	updateNote,
	deleteNote,
	downloadFile,
};
