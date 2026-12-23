# Luật dự án: 3D Insect Battle Simulator
- Stack bắt buộc: HTML + CSS + JavaScript ES Modules thuần + Three.js `0.170.0` (importmap jsDelivr). Chạy qua HTTP server (hoặc GitHub Pages), không dùng `file://`.
- Không dùng `setTimeout` / `setInterval` cho logic game; mọi timer chạy theo `simDt = Math.min(rawDt, 0.05) * timeScale`.
- Chỉ làm đúng phạm vi đợt được giao. KHÔNG tự ý refactor, đổi tên hàm/contract hoặc viết lại file đang chạy ổn.
- Không để lại `TODO`, `undefined`, hoặc bỏ trống tính năng đã yêu cầu.
- Sau mỗi đợt, tạo 1 commit gọn với thông điệp rõ ràng (kèm tag mốc nếu được phép), rồi báo cáo ngắn gọn: danh sách file đã tạo/sửa, những kiểm tra tĩnh đã chạy và 3–5 điểm tôi cần test bằng mắt.
