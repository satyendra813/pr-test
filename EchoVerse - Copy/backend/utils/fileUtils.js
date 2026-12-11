const fs = require('fs').promises;
const path = require('path');

/**
 * Generate a unique filename
 * @param {string} prefix - Prefix for the filename
 * @param {string} extension - File extension
 * @returns {string} - Generated filename
 */
function generateFileName(prefix, extension) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    return `${prefix}_${timestamp}_${random}.${extension}`;
}

/**
 * Save a buffer to a file
 * @param {Buffer} buffer - File buffer
 * @param {string} directory - Directory to save the file
 * @param {string} filename - Filename
 * @returns {Promise<string>} - Path to the saved file
 */
async function saveFile(buffer, directory, filename) {
    try {
        // Create directory if it doesn't exist
        await fs.mkdir(directory, { recursive: true });

        const filePath = path.join(directory, filename);
        await fs.writeFile(filePath, buffer);
        return filePath;
    } catch (error) {
        console.error('Error saving file:', error);
        throw new Error('Failed to save file');
    }
}

/**
 * Delete a file
 * @param {string} filePath - Path to the file
 * @returns {Promise<void>}
 */
async function deleteFile(filePath) {
    try {
        await fs.unlink(filePath);
    } catch (error) {
        console.error('Error deleting file:', error);
        throw new Error('Failed to delete file');
    }
}

/**
 * Get file extension from mime type
 * @param {string} mimeType - MIME type
 * @returns {string} - File extension
 */
function getExtensionFromMimeType(mimeType) {
    const mimeToExt = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/gif': 'gif',
        'audio/mpeg': 'mp3',
        'audio/wav': 'wav',
        'audio/ogg': 'ogg'
    };
    return mimeToExt[mimeType] || 'bin';
}

module.exports = {
    generateFileName,
    saveFile,
    deleteFile,
    getExtensionFromMimeType
}; 