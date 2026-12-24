import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../models/queue_models.dart';

class ApiException implements Exception {
  final String message;
  final int statusCode;

  const ApiException(this.message, this.statusCode);

  @override
  String toString() => message;
}

class QueuePulseApiClient {
  static const String defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8000',
  );
  static const String _tokenStorageKey = 'queuepulse_jwt';

  final String baseUrl;
  String? _token;

  QueuePulseApiClient({this.baseUrl = defaultBaseUrl});

  String? get token => _token;

  Uri wsUriForCenter(int centerId) {
    final parsed = Uri.parse(baseUrl);
    final wsScheme = parsed.scheme == 'https' ? 'wss' : 'ws';
    return parsed.replace(
      scheme: wsScheme,
      path: '/ws/centers/$centerId',
    );
  }

  Future<void> loadSavedToken() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString(_tokenStorageKey);
  }

  Future<void> _saveToken(String token) async {
    _token = token;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenStorageKey, token);
  }

  Future<void> logout() async {
    _token = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenStorageKey);
  }

  Map<String, String> _headers({bool authenticated = false}) {
    final headers = <String, String>{'Content-Type': 'application/json'};
    if (authenticated && _token != null) {
      headers['Authorization'] = 'Bearer $_token';
    }
    return headers;
  }

  dynamic _decodeResponse(http.Response response) {
    final body = response.body.isEmpty ? null : jsonDecode(response.body);
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return body;
    }
    final detail = body is Map<String, dynamic> && body['detail'] != null
        ? body['detail'].toString()
        : 'Request failed (${response.statusCode})';
    throw ApiException(detail, response.statusCode);
  }

  Future<AppUser> register({
    required String fullName,
    required String email,
    required String password,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/auth/register'),
      headers: _headers(),
      body: jsonEncode({
        'full_name': fullName,
        'email': email,
        'password': password,
        'role': 'user',
      }),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    await _saveToken(data['access_token'] as String);
    return AppUser.fromJson(data['user'] as Map<String, dynamic>);
  }

  Future<AppUser> login({
    required String email,
    required String password,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/auth/login'),
      headers: _headers(),
      body: jsonEncode({'email': email, 'password': password}),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    await _saveToken(data['access_token'] as String);
    return AppUser.fromJson(data['user'] as Map<String, dynamic>);
  }

  Future<AppUser> getMe() async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/v1/auth/me'),
      headers: _headers(authenticated: true),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    return AppUser.fromJson(data);
  }

  Future<List<ServiceCenter>> listCenters() async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/v1/centers'),
      headers: _headers(),
    );
    final data = _decodeResponse(res) as List<dynamic>;
    return data
        .map((item) => ServiceCenter.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<QueueSummary> getCenterQueue(int centerId) async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/v1/centers/$centerId/queue'),
      headers: _headers(),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    return QueueSummary.fromJson(data);
  }

  Future<QueueToken> bookToken(int centerId, {String? notes}) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/centers/$centerId/tokens'),
      headers: _headers(authenticated: true),
      body: jsonEncode({'notes': notes}),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    return QueueToken.fromJson(data);
  }

  Future<List<QueueToken>> getMyTokens() async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/v1/tokens/me'),
      headers: _headers(authenticated: true),
    );
    final data = _decodeResponse(res) as List<dynamic>;
    return data
        .map((item) => QueueToken.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<QueueToken> cancelToken(int tokenId) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/tokens/$tokenId/cancel'),
      headers: _headers(authenticated: true),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    return QueueToken.fromJson(data);
  }

  Future<List<AppointmentSlot>> listSlots(int centerId) async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/v1/centers/$centerId/slots'),
      headers: _headers(),
    );
    final data = _decodeResponse(res) as List<dynamic>;
    return data
        .map((item) => AppointmentSlot.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<AppointmentSlot> bookSlot(int slotId) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/slots/$slotId/book'),
      headers: _headers(authenticated: true),
    );
    final data = _decodeResponse(res) as Map<String, dynamic>;
    return AppointmentSlot.fromJson(data);
  }
}
