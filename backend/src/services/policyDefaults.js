const { POLICY_TYPES, POLICY_STATUS } = require('../models/Policy');

function html(blocks) {
  return blocks.map((block) => `<p>${block}</p>`).join('');
}

const COPY = {
  vi: {
    [POLICY_TYPES.TERMS_OF_SERVICE]: {
      title: 'Điều khoản dịch vụ',
      blocks: [
        'BuildMate là nền tảng xây dựng địa phương, kết nối chủ nhà, chủ đội thợ và chủ cửa hàng vật liệu. BuildMate điều phối yêu cầu sửa chữa, báo giá, đơn thi công và yêu cầu vật tư. BuildMate không phải nhà thầu thi công và không phải cửa hàng bán vật liệu.',
        'Khi tạo tài khoản, bạn xác nhận thông tin họ tên, email và số điện thoại là đúng. Email phải được xác thực bằng mã OTP trước khi đăng nhập. Mỗi người chỉ dùng tài khoản của mình.',
        'Chủ nhà gửi yêu cầu sửa chữa kèm địa điểm. Chủ đội thợ gửi báo giá. Đơn chỉ hình thành khi chủ nhà chấp nhận báo giá. Tiến độ thi công được cập nhật trên đơn để các bên cùng theo dõi.',
        'Đơn sửa chữa Contractor thu tiền cọc 15% trên BuildMate. Phí nền tảng 10% được chốt theo snapshot khi khách chấp nhận báo giá. Cửa hàng vật liệu dùng nền tảng miễn phí, không cọc và không hoa hồng. Thanh toán và hoàn tiền tuân theo Chính sách thanh toán và Chính sách hoàn tiền đang hiệu lực.',
        'BuildMate có thể tạm khóa tài khoản nếu phát hiện gian lận, quấy rối, thông tin giả hoặc giao dịch cố tình đưa ra ngoài nền tảng để trốn phí dịch vụ Contractor.',
      ],
    },
    [POLICY_TYPES.PRIVACY_POLICY]: {
      title: 'Chính sách bảo mật',
      blocks: [
        'BuildMate thu thập họ tên, email, số điện thoại, vai trò tài khoản và mật khẩu đã băm. Khi bạn dùng bản đồ hoặc gửi yêu cầu, nền tảng có thể lưu vị trí để ghép thợ và cửa hàng gần công trình.',
        'Số điện thoại và email dùng để xác thực OTP, đăng nhập và liên hệ trong phạm vi một đơn hàng. Mật khẩu không được lưu dạng đọc được.',
        'Thông tin liên hệ có thể được chia sẻ với đối tác của đúng đơn đó: chủ nhà, chủ đội thợ hoặc chủ cửa hàng vật liệu đang thực hiện công việc. BuildMate không bán dữ liệu cá nhân.',
        'Nhật ký đăng nhập, chấp nhận điều khoản và thao tác quản trị được lưu để xử lý tranh chấp. Bạn có thể yêu cầu cập nhật hồ sơ trong phần tài khoản.',
      ],
    },
    [POLICY_TYPES.CUSTOMER_POLICY]: {
      title: 'Chính sách khách hàng',
      blocks: [
        'Khách hàng là chủ nhà dùng BuildMate để tìm đội thợ gần nhà, gửi yêu cầu sửa chữa, nhận báo giá và theo dõi tiến độ.',
        'Mô tả hư hỏng và địa chỉ công trình cần đủ rõ để đội thợ báo giá. Báo giá chỉ có hiệu lực khi bạn chấp nhận trên nền tảng.',
        'Bạn thanh toán theo thỏa thuận trên đơn, đánh giá sau khi nghiệm thu và có thể gửi khiếu nại nếu tiến độ hoặc chất lượng không đúng thỏa thuận.',
        'Không yêu cầu thợ hoặc cửa hàng giao dịch ngoài BuildMate đối với phần việc đã tạo trên nền tảng.',
      ],
    },
    [POLICY_TYPES.CONTRACTOR_POLICY]: {
      title: 'Chính sách chủ đội thợ',
      blocks: [
        'Chủ đội thợ nhận việc, gửi báo giá và cập nhật tiến độ thi công cho chủ nhà trong khu vực mình phục vụ.',
        'Hồ sơ năng lực cần được duyệt trước khi đội xuất hiện công khai. Báo giá phải nêu hạng mục, đơn giá và phạm vi. Không thêm chi phí ngoài báo giá đã được chấp nhận nếu chưa có thỏa thuận mới trên đơn.',
        'Khi khách chấp nhận báo giá, BuildMate giữ 15% tiền cọc (mô phỏng trong đồ án). Contractor nhận 5% phần giữ hộ sau nghiệm thu hợp lệ; BuildMate ghi nhận 10% phí nền tảng. 85% còn lại khách thanh toán trực tiếp cho đội thợ. Không bắt đầu thi công khi chưa đóng cọc. Cập nhật tiến độ phải phản ánh hiện trường.',
        'Đội thợ chịu trách nhiệm an toàn thi công và chất lượng hạng mục mình nhận. BuildMate không thay mặt đội thợ ký hợp đồng dân sự với chủ nhà.',
      ],
    },
    [POLICY_TYPES.MATERIAL_STORE_POLICY]: {
      title: 'Chính sách chủ cửa hàng vật liệu',
      blocks: [
        'Chủ cửa hàng vật liệu đăng catalog vật liệu, giá tham khảo, tồn kho và ghi chú giao hàng để chủ nhà và đội thợ gửi yêu cầu vật tư. Cửa hàng sử dụng BuildMate miễn phí: không phí đăng ký, không phí tháng, không hoa hồng, không đặt cọc.',
        'Giá và đơn vị tính trên gian hàng là thông tin catalog. Báo giá nếu có chỉ mang tính tư vấn. BuildMate không tạo đơn mua, không thu tiền và không vận chuyển hộ cửa hàng.',
        'Hồ sơ cửa hàng cần được duyệt trước khi gian hàng công khai. Hình ảnh và mô tả không được gây hiểu nhầm về xuất xứ hoặc chất lượng.',
        'Thỏa thuận mua, giao hàng và thanh toán diễn ra trực tiếp giữa khách và cửa hàng, có thể trao đổi qua chat. Đơn vật liệu lịch sử nếu còn trên hệ thống được giữ nguyên, không chuyển thành giao dịch mới trên nền tảng.',
      ],
    },
    [POLICY_TYPES.PAYMENT_POLICY]: {
      title: 'Chính sách thanh toán',
      blocks: [
        'Đơn sửa chữa: khách thanh toán cọc 15% tổng báo giá đã chấp nhận. BuildMate giữ khoản này (escrow, mô phỏng trong đồ án). Phí nền tảng = 10% tổng báo giá, không phải 10% của tiền cọc. 85% còn lại khách thanh toán trực tiếp cho Contractor và không phải doanh thu BuildMate.',
        'Doanh thu BuildMate chỉ ghi nhận khi đơn sửa chữa đủ điều kiện quyết toán: đã đóng cọc, đã nghiệm thu, không tranh chấp đang chặn, và phần 85% đã được đối soát. Khi đó hệ thống giải ngân 5% cho Contractor và ghi 10% phí nền tảng.',
        'Yêu cầu vật tư không tạo đơn mua trên BuildMate, không đặt cọc, không hoa hồng và không phát sinh phí vận chuyển của nền tảng. Mọi thanh toán nếu có thuộc thỏa thuận trực tiếp giữa khách và cửa hàng.',
        'Cổng thanh toán hiện tại là mô phỏng cho đồ án. Trạng thái PAID/REFUNDED/RELEASED trên sổ cái demo không có nghĩa tiền thật đã chuyển. Giao dịch bị nghi ngờ gian lận có thể bị tạm giữ.',
      ],
    },
    [POLICY_TYPES.REFUND_POLICY]: {
      title: 'Chính sách hoàn tiền',
      blocks: [
        'Hủy đơn sửa chữa chưa đóng cọc: không phát sinh phí. Khách tự ý hủy sau khi đã đóng cọc 15%: khoản cọc không hoàn lại theo điều khoản đã chấp thuận (phân bổ 10% phí nền tảng và 5% hỗ trợ chi phí chuẩn bị cho nhà thầu), trừ trường hợp được hoàn tiền theo chính sách hoặc pháp luật. Nhà thầu không được tự ý hủy đơn sau khi đã nhận trách nhiệm; trường hợp nhà thầu vi phạm hoặc không thể thực hiện, khách hàng được hoàn toàn bộ 100% khoản cọc đã thanh toán thông qua quy trình xem xét của Admin.',
        'Hai bên thỏa thuận hủy: ghi số tiền đề xuất hoàn, không vượt số dư cọc đang giữ, Admin xác nhận. Khi có tranh chấp, escrow chuyển FROZEN, không giải ngân và không hoàn tự động.',
        'Yêu cầu vật tư không thu tiền trên nền tảng nên không phát sinh hoàn tiền nền tảng. Đơn vật liệu lịch sử nếu từng đặt cọc được giữ nguyên trên sổ lịch sử, không mở lại luồng mua hàng.',
        'Hoàn tiền cọc Contractor trên đồ án là giao dịch mô phỏng, ghi trên đơn gốc. Không hoàn hai lần cùng một khoản escrow.',
      ],
    },
  },
  en: {
    [POLICY_TYPES.TERMS_OF_SERVICE]: {
      title: 'Terms of Service',
      blocks: [
        'BuildMate is a local construction platform that connects homeowners, contractor crews, and material stores. BuildMate coordinates repair requests, quotations, construction orders, and material requests. BuildMate is not the contractor on site and is not the store selling materials.',
        'When you create an account you confirm that your name, email, and phone number are accurate. The email must be verified with a one-time code before sign-in. Each person uses only their own account.',
        'A homeowner sends a repair request with a location. A contractor sends a quotation. An order exists only after the homeowner accepts that quotation. Site progress is updated on the order so every party can follow it.',
        'Contractor repair orders collect a 15% deposit on BuildMate. The 10% platform fee is snapshotted when the customer accepts the quote. Material stores use the platform for free: no deposit and no commission. Payments and refunds follow the Payment Policy and Refund Policy then in effect.',
        'BuildMate may suspend an account for fraud, harassment, false information, or deliberately moving a contractor job off BuildMate to avoid the service fee.',
      ],
    },
    [POLICY_TYPES.PRIVACY_POLICY]: {
      title: 'Privacy Policy',
      blocks: [
        'BuildMate collects your name, email, phone number, account role, and a hashed password. When you use the map or send a request, the platform may store a location so it can match nearby crews and stores to the site.',
        'Phone number and email are used for one-time codes, sign-in, and contact limited to an order. Passwords are not stored in a readable form.',
        'Contact details may be shared with the other party of that same order: the homeowner, the contractor, or the material store doing the work. BuildMate does not sell personal data.',
        'Sign-in logs, policy acceptance, and admin actions are kept so disputes can be reviewed. You can update your profile from your account.',
      ],
    },
    [POLICY_TYPES.CUSTOMER_POLICY]: {
      title: 'Customer Policy',
      blocks: [
        'A customer is a homeowner who uses BuildMate to find a nearby crew, send a repair request, receive quotations, and follow progress.',
        'Describe the damage and the site address clearly enough for a crew to quote. A quotation takes effect only when you accept it on the platform.',
        'You pay according to the agreement on the order, leave a review after acceptance, and may file a complaint if progress or quality does not match that agreement.',
        'Do not ask a crew or a store to settle, off BuildMate, work that was opened on the platform.',
      ],
    },
    [POLICY_TYPES.CONTRACTOR_POLICY]: {
      title: 'Contractor Policy',
      blocks: [
        'A contractor takes jobs, sends quotations, and updates construction progress for homeowners in the area they serve.',
        'A crew profile must be approved before it is listed publicly. A quotation must state the items, unit prices, and scope. Do not add charges beyond an accepted quotation unless a new agreement is recorded on the order.',
        'When a customer accepts a quote, BuildMate holds 15% as a deposit (mock in this thesis). The contractor receives the 5% hold after valid acceptance; BuildMate records a 10% platform fee. The remaining 85% is paid directly to the contractor. Work cannot start before the deposit is paid. Progress updates must match the site.',
        'The crew is responsible for site safety and for the quality of the work it accepts. BuildMate does not sign the construction contract with the homeowner in the crew’s place.',
      ],
    },
    [POLICY_TYPES.MATERIAL_STORE_POLICY]: {
      title: 'Material Store Policy',
      blocks: [
        'A material store owner lists a catalog of materials, reference prices, stock, and delivery notes so homeowners and crews can send material requests. Stores use BuildMate for free: no signup fee, no monthly fee, no commission, and no deposit.',
        'The price and unit on a listing are catalog information. Any quote is advisory only. BuildMate does not create a purchase order, collect payment, or ship goods for the store.',
        'The store profile must be approved before the shop is public. Photos and descriptions must not misstate origin or quality.',
        'Buying, delivery, and payment are agreed directly between the customer and the store, including through chat. Historical material orders remain on record and are not reopened as new platform purchases.',
      ],
    },
    [POLICY_TYPES.PAYMENT_POLICY]: {
      title: 'Payment Policy',
      blocks: [
        'Repair orders: the customer pays a 15% deposit on the accepted quote. BuildMate holds that amount (escrow, mocked in this thesis). Platform fee = 10% of the quote total, not 10% of the deposit. The remaining 85% is paid directly to the contractor and is not BuildMate revenue.',
        'BuildMate revenue is recorded only when a repair order is eligible to settle: deposit paid, customer accepted, no blocking complaint, and the 85% remainder reconciled. Then the system releases 5% to the contractor and posts the 10% platform fee.',
        'A material request does not create a BuildMate purchase order, deposit, commission, or platform shipping fee. Any payment belongs to a direct agreement between the customer and the store.',
        'The current gateway is a mock for the thesis. PAID/REFUNDED/RELEASED on the demo ledger does not mean real money moved. A transaction suspected of fraud may be held.',
      ],
    },
    [POLICY_TYPES.REFUND_POLICY]: {
      title: 'Refund Policy',
      blocks: [
        'Cancelling a repair order before the deposit is paid creates no fee. If the customer voluntary cancels after the 15% deposit is paid, the deposit is non-refundable per accepted terms (allocated 10% platform fee and 5% contractor preparation compensation), unless eligible for policy/legal refund. Contractors may not unilaterally cancel after accepting responsibility; in case of contractor breach, customer receives a full 100% deposit refund via Admin review.',
        'A mutual cancellation records a proposed refund, never above the held deposit, and needs admin confirmation. A dispute freezes escrow: no payout and no automatic refund.',
        'A material request does not collect platform payment, so it does not create a platform refund. Historical material orders that once held a deposit stay on the ledger and are not reopened as a purchase flow.',
        'Contractor deposit refunds in this thesis are mock ledger entries on the original order. The same escrow cannot be refunded twice.',
      ],
    },
  },
};

function defaultPolicies() {
  const now = new Date();
  return ['vi', 'en'].flatMap((language) =>
    Object.entries(COPY[language]).map(([type, item]) => ({
      title: item.title,
      type,
      language,
      content: html(item.blocks),
      version: '1.0',
      status: POLICY_STATUS.ACTIVE,
      effectiveDate: now,
    }))
  );
}

module.exports = { defaultPolicies };
