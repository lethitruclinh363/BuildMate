import { useRef, useState } from 'react';
import { Camera, Loader2, Star, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { reviewApi } from '../services/review.api';
import { getApiErrorMessage } from '@/lib/api';

const MAX_IMAGES = 5;
const MAX_FILE_SIZE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];

export function ReviewForm({
  onSubmit,
  busy,
  title,
  placeholder,
}: {
  onSubmit: (payload: { rating: number; comment: string; images: string[] }) => void | Promise<void>;
  busy?: boolean;
  title?: string;
  placeholder?: string;
}) {
  const { t, locale, te } = useI18n();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isEn = locale === 'en';

  const getRatingDescription = (r: number) => {
    switch (r) {
      case 5:
        return isEn ? 'Excellent' : 'Xuất sắc';
      case 4:
        return isEn ? 'Good' : 'Tốt';
      case 3:
        return isEn ? 'Average' : 'Bình thường';
      case 2:
        return isEn ? 'Poor' : 'Tệ';
      case 1:
        return isEn ? 'Terrible' : 'Rất tệ';
      default:
        return '';
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFileError('');

    const availableSlots = MAX_IMAGES - images.length;
    if (availableSlots <= 0) {
      setFileError(
        isEn
          ? `Maximum of ${MAX_IMAGES} photos allowed.`
          : `Tối đa ${MAX_IMAGES} hình ảnh cho mỗi đánh giá.`
      );
      return;
    }

    const selectedFiles = Array.from(files).slice(0, availableSlots);

    // Validate all files first
    for (const file of selectedFiles) {
      if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
        setFileError(
          isEn
            ? `Invalid format: ${file.name}. Only JPG, JPEG, PNG, and WebP are supported.`
            : `Ảnh ${file.name} không đúng định dạng. Chỉ hỗ trợ JPG, JPEG, PNG và WebP.`
        );
        return;
      }
      if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        setFileError(
          isEn
            ? `File ${file.name} exceeds ${MAX_FILE_SIZE_MB}MB limit.`
            : `Ảnh ${file.name} vượt quá dung lượng tối đa ${MAX_FILE_SIZE_MB}MB.`
        );
        return;
      }
    }

    // Upload files sequentially or concurrently
    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedFiles) {
        const res = await reviewApi.uploadImage(file);
        if (res.data?.data?.url) {
          uploadedUrls.push(res.data.data.url);
        }
      }
      setImages((prev) => [...prev, ...uploadedUrls].slice(0, MAX_IMAGES));
    } catch (err) {
      setFileError(te(getApiErrorMessage(err)) || (isEn ? 'Failed to upload photo.' : 'Tải ảnh thất bại.'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setFileError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || submitting || uploading) return;

    if (!comment.trim()) {
      setCommentError(
        isEn ? 'Please share your review comments.' : 'Vui lòng nhập nhận xét của bạn.'
      );
      return;
    }

    setCommentError('');
    setSubmitting(true);
    try {
      await onSubmit({
        rating,
        comment: comment.trim(),
        images,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const currentActiveStar = hoverRating || rating;

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      {/* Question & Interactive Stars */}
      <div className="text-center space-y-3">
        <h3 className="font-bold text-navy-800 text-base sm:text-lg">
          {title || (isEn ? 'How would you rate the service?' : 'Bạn đánh giá dịch vụ như thế nào?')}
        </h3>

        <div className="flex justify-center items-center gap-2">
          {[1, 2, 3, 4, 5].map((starNum) => (
            <button
              key={starNum}
              type="button"
              disabled={busy || submitting}
              onClick={() => setRating(starNum)}
              onMouseEnter={() => setHoverRating(starNum)}
              onMouseLeave={() => setHoverRating(null)}
              className="p-1 focus:outline-none transition-transform hover:scale-110 active:scale-95 disabled:hover:scale-100"
              aria-label={`${starNum} stars`}
            >
              <Star
                className={cn(
                  'h-8 w-8 sm:h-9 sm:w-9 transition-colors',
                  starNum <= currentActiveStar
                    ? 'fill-copper-500 text-copper-500'
                    : 'fill-slate-100 text-slate-200'
                )}
              />
            </button>
          ))}
        </div>

        <p className="text-sm font-semibold text-copper-600 min-h-[20px]">
          {getRatingDescription(currentActiveStar)}
        </p>
      </div>

      {/* Review Comments Textarea */}
      <div className="space-y-1.5">
        <label htmlFor="review-comment" className="block text-sm font-semibold text-navy-800">
          {t('review.comment')} <span className="text-rose-500">*</span>
        </label>
        <textarea
          id="review-comment"
          rows={4}
          value={comment}
          maxLength={1000}
          disabled={busy || submitting}
          onChange={(e) => {
            setComment(e.target.value);
            if (commentError && e.target.value.trim()) {
              setCommentError('');
            }
          }}
          placeholder={
            placeholder ||
            (isEn
              ? 'Share your experience regarding work quality, service attitude, and repair results...'
              : 'Chia sẻ trải nghiệm của bạn về chất lượng công việc, thái độ phục vụ và kết quả sửa chữa...')
          }
          className={cn(
            'w-full rounded-xl border p-3.5 text-sm text-navy-800 placeholder:text-slate-400 focus:outline-none transition leading-relaxed resize-none',
            commentError
              ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
              : 'border-slate-200 focus:border-copper-500 focus:ring-2 focus:ring-copper-200'
          )}
        />
        <div className="flex justify-between items-center text-xs">
          {commentError ? (
            <span className="text-rose-500 font-medium">{commentError}</span>
          ) : (
            <span className="text-slate-400">
              {isEn ? 'Required field' : 'Trường bắt buộc'}
            </span>
          )}
          <span className="text-slate-400 font-mono">{comment.length}/1000</span>
        </div>
      </div>

      {/* Attached Images Section */}
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-navy-800">
          {isEn ? 'Actual Photos (Optional)' : 'Hình ảnh thực tế (không bắt buộc)'}
        </label>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {/* Upload Button */}
          {images.length < MAX_IMAGES && (
            <button
              type="button"
              disabled={busy || submitting || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="group h-24 w-24 rounded-xl border-2 border-dashed border-slate-300 hover:border-copper-500 hover:text-copper-600 bg-slate-50/70 hover:bg-copper-50/20 transition flex flex-col items-center justify-center text-slate-500 gap-1.5 focus:outline-none focus:ring-2 focus:ring-copper-500 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-6 w-6 animate-spin text-copper-600" />
              ) : (
                <Camera className="h-6 w-6 text-slate-400 group-hover:text-copper-600 transition-colors" />
              )}
              <span className="text-xs font-medium">
                {uploading
                  ? isEn
                    ? 'Uploading...'
                    : 'Đang tải...'
                  : isEn
                  ? 'Add photo'
                  : 'Thêm ảnh'}
              </span>
            </button>
          )}

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />

          {/* Thumbnail Previews */}
          {images.map((src, idx) => (
            <div
              key={idx}
              className="relative h-24 w-24 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shadow-2xs group"
            >
              <img
                src={mediaUrl(src)}
                alt={`Review photo ${idx + 1}`}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                disabled={busy || submitting}
                onClick={() => removeImage(idx)}
                className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-slate-900/70 text-white hover:bg-rose-600 transition"
                title={isEn ? 'Remove image' : 'Xóa ảnh'}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {fileError ? (
          <p className="text-xs text-rose-500 font-medium">{fileError}</p>
        ) : null}

        <p className="text-xs text-slate-400">
          {isEn
            ? `Up to ${MAX_IMAGES} photos. JPG, JPEG, PNG, and WebP supported (max ${MAX_FILE_SIZE_MB}MB/photo).`
            : `Tối đa ${MAX_IMAGES} ảnh. Hỗ trợ JPG, JPEG, PNG và WebP (tối đa ${MAX_FILE_SIZE_MB}MB/ảnh).`}
        </p>
      </div>

      <div className="border-t border-slate-100 pt-2" />

      {/* Submit Button */}
      <Button
        type="submit"
        variant="copper"
        loading={busy || submitting || uploading}
        disabled={busy || submitting || uploading}
        className="w-full py-3 text-base font-bold shadow-xs transition"
      >
        {t('review.submit')}
      </Button>
    </form>
  );
}
