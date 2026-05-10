# 818Long Daily Rewards

Tiện ích mở rộng trình duyệt giúp nhận thưởng điểm danh và nhiệm vụ hàng ngày từ [mf.818long.com](http://mf.818long.com/) một cách nhanh chóng.

## Tính năng

- **Tự động nhận thưởng hàng ngày** – Nhận thưởng điểm danh và phần thưởng nhiệm vụ điểm danh chỉ với một cú nhấp chuột
- **Hỗ trợ nhiều tài khoản** – Lưu và quản lý nhiều tài khoản game
- **Nhập hàng loạt tài khoản** – Thêm nhiều tài khoản cùng lúc theo định dạng `username,password`
- **Phát hiện thông minh** – Tài khoản đã nhận thưởng trong ngày sẽ được đánh dấu ✅ để tránh nhận trùng
- **Xử lý Captcha** – Tự động lấy và hiển thị captcha để bạn nhập thủ công khi đăng nhập
- **Giao diện song ngữ** – Hỗ trợ Tiếng Anh và Tiếng Việt

## Yêu cầu

- Trình duyệt nhân Chromium (Chrome, Edge, Brave, Opera, v.v.)
- Website [mf.818long.com](http://mf.818long.com/) phải có thể truy cập được
- Cần có ít nhất một tab mở sẵn `mf.818long.com` (hoặc tiện ích sẽ tự mở một tab mới)

## Cài đặt (Chế độ Nhà phát triển / Unpacked)

Tiện ích này chưa được đăng lên Chrome Web Store. Bạn cần cài đặt ở chế độ unpacked (nhà phát triển).

### Bước 1: Tải tiện ích

Clone hoặc tải repository này về máy tính.

```bash
git clone <repository-url>
cd auto_daily
```

Hoặc tải file ZIP và giải nén.

### Bước 2: Mở trang Quản lý tiện ích

Mở trình duyệt và truy cập URL:

```
chrome://extensions/
```

Hoặc với Microsoft Edge:

```
edge://extensions/
```

### Bước 3: Bật Chế độ Nhà phát triển

Bật **Chế độ Nhà phát triển** (Developer mode) – thường ở góc trên bên phải.

### Bước 4: Tải tiện ích chưa đóng gói

1. Nhấn **Tải tiện ích đã giải nén** (Load unpacked)
2. Chọn thư mục **`extension/`** bên trong thư mục vừa tải về/giải nén (thư mục chứa file `manifest.json`)
3. Tiện ích sẽ xuất hiện trong danh sách tiện ích

### Bước 5: Ghim tiện ích 

Nhấn vào biểu tượng tiện ích (🧩) trên thanh công cụ và ghim **"818Long Daily Rewards"** để truy cập nhanh.

## Cách sử dụng

1. **Mở website game**: Đảm bảo [mf.818long.com](http://mf.818long.com/) đang mở trong ít nhất một tab trình duyệt.
2. **Mở tiện ích**: Nhấn vào biểu tượng tiện ích trên thanh công cụ.
3. **Thêm tài khoản**:
   - Nhập `tên đăng nhập` và `mật khẩu`, sau đó nhấn **Thêm tài khoản**
   - Hoặc nhấn **Thêm hàng loạt** để dán nhiều tài khoản:
     ```
     username1,password1
     username2,password2
     username3,password3
     ```
4. **Nhận thưởng**: Nhấn nút **Nhận** bên cạnh tài khoản muốn nhận.
5. **Nhập captcha**: Nếu được yêu cầu, nhập mã captcha hiển thị trong popup và nhấn **Đăng nhập & Nhận**.
6. **Xong!** Tiện ích sẽ tự động nhận cả thưởng điểm danh và thưởng nhiệm vụ điểm danh hàng ngày.

Tài khoản được đánh dấu ✅ là đã nhận thưởng trong ngày (tính theo múi giờ Trung Quốc/Shanghai, UTC+8).

## Cấu trúc thư mục

```
extension/
├── manifest.json      # Manifest tiện ích (Manifest V3)
├── popup.html         # Giao diện popup
├── popup.js           # Logic chính & nhận thưởng
├── popup.css          # Định dạng giao diện
├── apiClient.js       # Tiện ích giao tiếp API
└── i18n.js            # Đa ngôn ngữ (EN / VI)
```

## Quyền truy cập

Tiện ích yêu cầu các quyền sau:

- `activeTab` – Tương tác với tab hiện tại
- `cookies` – Truy cập cookie để xác thực
- `scripting` – Chèn script để giao tiếp với API game
- `storage` – Lưu danh sách tài khoản cục bộ
- `tabs` – Tìm hoặc mở tab website game

Quyền truy cập host bị giới hạn ở:
- `http://mf.818long.com/*`
- `http://mfapi.818long.com/*`

Thông tin đăng nhập của bạn được lưu **cục bộ** trong trình duyệt và không bao giờ được gửi đi đâu ngoài máy chủ game chính thức.

## Lưu ý

- Thưởng được làm mới lại hàng ngày vào nửa đêm theo múi giờ **Trung Quốc/Shanghai (UTC+8)**.
- Nếu đăng nhập thất bại do captcha hết hạn, chỉ cần thử lại.
- Tiện ích cần có một tab mở sẵn website game để chia sẻ cookie/dữ liệu phiên đăng nhập.

## Tuyên bố từ chối trách nhiệm

Đây là công cụ bên thứ ba không chính thức. Sử dụng với rủi ro tự chịu. Tác giả không liên kết với 818Long hoặc các nhà điều hành của họ.
