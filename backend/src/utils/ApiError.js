/**
 * Lỗi nghiệp vụ do Service ném ra (400/401/403/404/409...).
 * errorHandler đọc statusCode + message rồi trả JSON fail().
 */
class ApiError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.status = statusCode;
    this.details = details;
    if (details && typeof details === 'object' && details.code) {
      this.code = details.code;
    }
    this.isOperational = true;
  }
}

module.exports = { ApiError };
