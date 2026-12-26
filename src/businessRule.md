# Payment Business Rules

## BR-01: Available Roles

Hệ thống có 4 role:

* admin
* user
* plus
* premium

## BR-02: Plans Available For Purchase

Người dùng chỉ có thể mua:

* Plus
* Premium

Không có thanh toán cho role admin.

## BR-03: Price Management

Giá gói được quản lý ở backend.

Frontend chỉ gửi:

{
"plan": "plus"
}

hoặc

{
"plan": "premium"
}

Backend tự xác định amount tương ứng.

Ví dụ:

* plus → 20.000đ
* premium → 100.000đ

Frontend không được phép gửi amount.

## BR-04: Upgrade Rules

Người dùng role user:

* Có thể mua Plus
* Có thể mua Premium

Người dùng role plus:

* Có thể nâng cấp lên Premium

Người dùng role premium:

* Không được mua lại Plus
* Không được mua lại Premium

## BR-05: Successful Payment

Sau khi thanh toán thành công:

* Mua Plus → role = plus
* Mua Premium → role = premium

Chỉ cập nhật role khi giao dịch được xác nhận thành công.

## BR-06: Failed Payment

Nếu thanh toán thất bại:

* Không thay đổi role
* Không thay đổi dữ liệu người dùng

## BR-07: Unauthorized Purchase

Người dùng chưa đăng nhập không được tạo giao dịch thanh toán.

Tất cả API payment yêu cầu xác thực JWT.

## BR-08: Admin Restrictions

Admin không được sử dụng luồng mua Plus hoặc Premium.

Admin giữ nguyên role admin.

## BR-09: Return URL

Sau khi thanh toán:

* Thành công → redirect về frontend success page
* Thất bại → redirect về frontend fail page

Ví dụ:

* /payment/success
* /payment/fail

## BR-10: Audit Trail

Mỗi giao dịch cần được lưu lại:

* userId
* plan
* amount
* transactionId
* status
* createdAt

Để phục vụ tra cứu và đối soát sau này.

## BR-11: Phase 1 Scope

Phase đầu chỉ triển khai:

* Create Payment URL
* Redirect thanh toán
* Return URL
* Update role khi thanh toán thành công

Chưa triển khai:

* Subscription expiration
* Auto renewal
* Refund
* Downgrade plan
* IPN/Webhook synchronization
