import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useDragControls } from "framer-motion";

/**
 * Hằng số vật lý lò xo chuẩn Apple iOS (Core Animation / UIKit Spring)
 * Chỉ biến đổi các thuộc tính chạy trên GPU (transform: translate/scale, opacity).
 */
export const IOS_SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const IOS_BOUNCY_SPRING = {
  type: "spring",
  stiffness: 500,
  damping: 26,
  mass: 0.72,
};

export const IOS_TAP = {
  scale: 0.96,
  opacity: 0.85,
  transition: { duration: 0.1 },
};

export const IOS_SEAT_TAP = {
  scale: 0.92,
  opacity: 0.88,
  transition: { type: "spring", stiffness: 540, damping: 24 },
};

/**
 * iOS Bottom Sheet / Modal:
 * - Render qua React Portal ra document.body để luôn cố định giữa màn hình (tránh bị khóa bởi will-change: transform của trang).
 * - Trượt từ dưới lên theo lò xo IOS_SPRING.
 * - Có thanh kéo (grabber) phía trên và hỗ trợ vuốt xuống từ thanh grabber (drag="y" + dragListener={false}).
 * - Đặt dragListener={false} trên thân hộp thoại để các thao tác click nút Xác nhận, nhập liệu, chọn gợi ý địa chỉ không bị cử chỉ kéo chặn mất.
 */
export function IosBottomSheet({
  open,
  onClose,
  maxWidthClass = "max-w-lg",
  children,
}) {
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && onClose) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleDragEnd = (_event, info) => {
    if (info.offset.y > 90 || info.velocity.y > 420) {
      if (onClose) onClose();
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    React.createElement(
      AnimatePresence,
      null,
      open
        ? React.createElement(
            motion.div,
            {
              key: "ios-sheet-backdrop",
              initial: { opacity: 0 },
              animate: { opacity: 1 },
              exit: { opacity: 0 },
              transition: { duration: 0.18 },
              onClick: onClose,
              className:
                "fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4",
            },
            React.createElement(
              motion.div,
              {
                key: "ios-sheet-panel",
                initial: { y: 80, opacity: 0 },
                animate: { y: 0, opacity: 1 },
                exit: { y: 80, opacity: 0 },
                transition: IOS_SPRING,
                drag: "y",
                dragControls: dragControls,
                dragListener: false,
                dragConstraints: { top: 0, bottom: 0 },
                dragElastic: { top: 0.04, bottom: 0.5 },
                onDragEnd: handleDragEnd,
                onClick: (e) => e.stopPropagation(),
                className: `bg-white dark:bg-[#1E293B] w-full ${maxWidthClass} rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-slate-200/70 dark:border-slate-700/80 max-h-[92vh] overflow-y-auto ios-scroll`,
              },
              // Thanh kéo Grabber chuẩn iOS ở đỉnh Bottom Sheet
              React.createElement(
                "div",
                {
                  onPointerDown: (e) => dragControls.start(e),
                  title: "Vuốt xuống để đóng",
                  className:
                    "w-full pt-0.5 pb-3 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing select-none touch-none",
                },
                React.createElement("div", {
                  className:
                    "w-11 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 transition-transform hover:scale-x-110",
                })
              ),
              children
            )
          )
        : null
    ),
    document.body
  );
}
