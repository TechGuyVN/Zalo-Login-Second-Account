<p align="center">
  <img src="assets/zalo.png" width="96" alt="logo">
</p>

<h1 align="center">Zalo Login Second Account</h1>

<p align="center">
  Ứng dụng desktop cho Windows giúp bạn <b>đăng nhập 2 tài khoản Zalo trên cùng 1 máy</b>,<br>
  hoặc <b>dùng 1 tài khoản Zalo trên 2 máy khác nhau</b>, kèm thông báo tin nhắn mới như app thật.
</p>

<p align="center">
  <a href="https://github.com/TechGuyVN/Zalo-Login-Second-Account/releases/latest"><b>⬇ Tải bản cài đặt mới nhất</b></a>
</p>

---

## Vì sao cần ứng dụng này?

Zalo PC chính thức chỉ cho đăng nhập **một tài khoản** tại một thời điểm. Muốn dùng thêm tài khoản thứ hai, bạn thường phải mở trình duyệt vào `chat.zalo.me`. Cách này bất tiện: tab dễ bị đóng nhầm, không có icon riêng trên taskbar, và thông báo phụ thuộc vào trình duyệt.

Ứng dụng này đóng gói **Zalo Web** thành một app desktop riêng. Zalo nhận diện nó là trình duyệt Chrome thông thường, nên app chạy song song với Zalo PC mà không đụng nhau.

### Trường hợp 1: 2 tài khoản Zalo trên 1 máy

| Ứng dụng | Tài khoản |
|---|---|
| Zalo PC (bản chính thức) | Tài khoản **A** (ví dụ: cá nhân) |
| **Zalo Login Second Account** | Tài khoản **B** (ví dụ: công việc) |

Cả hai chạy cùng lúc, mỗi bên có cửa sổ, icon và thông báo riêng.

### Trường hợp 2: 1 tài khoản Zalo trên 2 máy khác nhau

| Máy | Cách đăng nhập |
|---|---|
| Máy 1 | Zalo PC (bản chính thức) |
| Máy 2 | **Zalo Login Second Account** (phiên Zalo Web) |

Vì app dùng phiên **Zalo Web**, nó không chiếm phiên Zalo PC trên máy kia. Bạn đọc và trả lời tin nhắn được ở cả hai nơi.

> Giới hạn số phiên đăng nhập đồng thời do Zalo quyết định và có thể thay đổi theo chính sách của Zalo.

## Tính năng

- **Đăng nhập một lần, dùng lâu dài**: phiên đăng nhập, tin nhắn đã đồng bộ (IndexedDB, Local Storage) và cookie được lưu lại. Mở lại app không phải quét QR.
- **Thông báo tin nhắn mới kiểu Windows native**: hiện tên người gửi, nội dung tin, avatar tròn và âm báo tin nhắn. Bấm vào thông báo là mở ngay app.
- **Chạy nền ở khay hệ thống**: bấm nút X chỉ thu app xuống khay, app vẫn nhận tin.
- **Báo tin chưa đọc**: icon khay chuyển đỏ và nút trên taskbar nhấp nháy khi có tin mới.
- **Khởi động cùng Windows**: bật trong menu khay.
- **Giả lập trình duyệt Chrome**: User-Agent và Client Hints giống Google Chrome, nên Zalo Web hoạt động đầy đủ.
- Hỗ trợ gọi thoại và gọi video (đã cấp sẵn quyền micro và camera).
- Link ngoài Zalo tự mở bằng trình duyệt mặc định.

## Cài đặt

1. Vào trang [**Releases**](https://github.com/TechGuyVN/Zalo-Login-Second-Account/releases/latest) và tải một trong hai file:
   - `Zalo-Setup.exe`: **bộ cài đặt** (khuyên dùng). Cài một chạm, không cần quyền admin, tự tạo shortcut trên Desktop và trong Start Menu.
   - `Zalo.exe`: **bản portable**. Không cần cài, chạy trực tiếp.
2. Mở app và quét mã QR bằng Zalo trên điện thoại.
3. Xong. Những lần sau app tự đăng nhập.

> **Windows SmartScreen** có thể cảnh báo *"Windows protected your PC"* vì file chưa được ký số. Bấm **More info → Run anyway** để tiếp tục.

## Sử dụng

| Thao tác | Cách làm |
|---|---|
| Mở lại cửa sổ | Bấm icon Zalo ở khay hệ thống |
| Thoát hẳn | Chuột phải icon khay → **Thoát** |
| Thử thông báo | Chuột phải icon khay → **Thử thông báo** |
| Tải lại trang | `Ctrl + R` hoặc `F5` |
| Mở DevTools | `F12` |

**Không thấy thông báo?** Kiểm tra *Settings → System → Notifications*: mục **Zalo** phải đang bật và chế độ *Do not disturb* phải đang tắt.

**Cửa sổ bị trắng?** Mặc định app đã tắt tăng tốc phần cứng để tránh lỗi này. Nếu muốn bật lại GPU, đặt biến môi trường `ZALO_GPU=1`.

**Dữ liệu lưu ở đâu?** Tại `%APPDATA%\Zalo Web Desktop`. Gỡ cài đặt không xóa thư mục này. Muốn đăng xuất hoàn toàn, hãy xóa thư mục đó.

## Build từ mã nguồn

Yêu cầu: Node.js 20 trở lên và Windows 10/11.

```bash
git clone https://github.com/TechGuyVN/Zalo-Login-Second-Account.git
cd Zalo-Login-Second-Account
npm install
npm start          # chạy thử
npm run dist       # build Zalo-Setup.exe + Zalo.exe vào thư mục dist/
```

### Cấu trúc

```
src/main.js      # cửa sổ, khay hệ thống, giả lập Chrome, thông báo Windows, lưu phiên
src/preload.js   # chuyển Notification của Zalo Web sang toast Windows
assets/          # logo, icon
```

## Lưu ý

- Đây là dự án cá nhân, **không phải sản phẩm chính thức** và không liên kết với VNG hay Zalo. "Zalo" và logo Zalo là thương hiệu của chủ sở hữu tương ứng.
- App chỉ hiển thị trang `https://chat.zalo.me` chính thức. App không thu thập hay gửi dữ liệu của bạn đi đâu khác; mọi dữ liệu nằm trên máy bạn.
- Hãy sử dụng phù hợp với điều khoản dịch vụ của Zalo.
