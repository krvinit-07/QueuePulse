class AppUser {
  final int id;
  final String fullName;
  final String email;
  final String role;

  const AppUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.role,
  });

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: json['id'] as int,
      fullName: json['full_name'] as String,
      email: json['email'] as String,
      role: json['role'] as String,
    );
  }
}

class ServiceCenter {
  final int id;
  final String name;
  final String category;
  final String location;
  final int avgServiceMinutes;
  final bool isActive;

  const ServiceCenter({
    required this.id,
    required this.name,
    required this.category,
    required this.location,
    required this.avgServiceMinutes,
    required this.isActive,
  });

  factory ServiceCenter.fromJson(Map<String, dynamic> json) {
    return ServiceCenter(
      id: json['id'] as int,
      name: json['name'] as String,
      category: json['category'] as String,
      location: json['location'] as String,
      avgServiceMinutes: json['avg_service_minutes'] as int,
      isActive: json['is_active'] as bool,
    );
  }
}

class QueueToken {
  final int id;
  final int serviceCenterId;
  final int userId;
  final int? counterId;
  final int tokenNumber;
  final String queueDate;
  final String status;
  final String? notes;
  final int? positionAhead;
  final int? estimatedWaitMinutes;

  const QueueToken({
    required this.id,
    required this.serviceCenterId,
    required this.userId,
    required this.counterId,
    required this.tokenNumber,
    required this.queueDate,
    required this.status,
    required this.notes,
    required this.positionAhead,
    required this.estimatedWaitMinutes,
  });

  factory QueueToken.fromJson(Map<String, dynamic> json) {
    return QueueToken(
      id: json['id'] as int,
      serviceCenterId: json['service_center_id'] as int,
      userId: json['user_id'] as int,
      counterId: json['counter_id'] as int?,
      tokenNumber: json['token_number'] as int,
      queueDate: json['queue_date'] as String,
      status: json['status'] as String,
      notes: json['notes'] as String?,
      positionAhead: json['position_ahead'] as int?,
      estimatedWaitMinutes: json['estimated_wait_minutes'] as int?,
    );
  }
}

class QueueSummary {
  final ServiceCenter serviceCenter;
  final String queueDate;
  final int openCounters;
  final int waitingCount;
  final List<QueueToken> servingTokens;
  final List<QueueToken> waitingTokens;

  const QueueSummary({
    required this.serviceCenter,
    required this.queueDate,
    required this.openCounters,
    required this.waitingCount,
    required this.servingTokens,
    required this.waitingTokens,
  });

  factory QueueSummary.fromJson(Map<String, dynamic> json) {
    return QueueSummary(
      serviceCenter: ServiceCenter.fromJson(
        json['service_center'] as Map<String, dynamic>,
      ),
      queueDate: json['queue_date'] as String,
      openCounters: json['open_counters'] as int,
      waitingCount: json['waiting_count'] as int,
      servingTokens: (json['serving_tokens'] as List<dynamic>)
          .map((item) => QueueToken.fromJson(item as Map<String, dynamic>))
          .toList(),
      waitingTokens: (json['waiting_tokens'] as List<dynamic>)
          .map((item) => QueueToken.fromJson(item as Map<String, dynamic>))
          .toList(),
    );
  }
}

class AppointmentSlot {
  final int id;
  final int serviceCenterId;
  final String slotDate;
  final String startTime;
  final String endTime;
  final String status;

  const AppointmentSlot({
    required this.id,
    required this.serviceCenterId,
    required this.slotDate,
    required this.startTime,
    required this.endTime,
    required this.status,
  });

  factory AppointmentSlot.fromJson(Map<String, dynamic> json) {
    return AppointmentSlot(
      id: json['id'] as int,
      serviceCenterId: json['service_center_id'] as int,
      slotDate: json['slot_date'] as String,
      startTime: json['start_time'] as String,
      endTime: json['end_time'] as String,
      status: json['status'] as String,
    );
  }
}
