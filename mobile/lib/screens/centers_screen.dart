import 'dart:async';

import 'package:flutter/material.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../models/queue_models.dart';
import '../services/api_client.dart';

class CentersScreen extends StatefulWidget {
  final QueuePulseApiClient api;

  const CentersScreen({super.key, required this.api});

  @override
  State<CentersScreen> createState() => _CentersScreenState();
}

class _CentersScreenState extends State<CentersScreen> {
  late Future<List<ServiceCenter>> _centersFuture;

  @override
  void initState() {
    super.initState();
    _centersFuture = widget.api.listCenters();
  }

  Future<void> _refresh() async {
    setState(() {
      _centersFuture = widget.api.listCenters();
    });
    await _centersFuture;
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: FutureBuilder<List<ServiceCenter>>(
        future: _centersFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return ListView(
              padding: const EdgeInsets.all(24),
              children: [
                Text('Failed to load service centers: ${snapshot.error}'),
              ],
            );
          }
          final centers = snapshot.data ?? const [];
          if (centers.isEmpty) {
            return ListView(
              padding: const EdgeInsets.all(24),
              children: const [
                Text('No active service centers yet. Create one from the staff web dashboard.'),
              ],
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: centers.length,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (context, index) {
              final center = centers[index];
              return Card(
                child: ListTile(
                  title: Text(center.name),
                  subtitle: Text('${center.category} · ${center.location}'),
                  trailing: Text('~${center.avgServiceMinutes}m/visit'),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => CenterQueueScreen(
                        api: widget.api,
                        center: center,
                      ),
                    ),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class CenterQueueScreen extends StatefulWidget {
  final QueuePulseApiClient api;
  final ServiceCenter center;

  const CenterQueueScreen({
    super.key,
    required this.api,
    required this.center,
  });

  @override
  State<CenterQueueScreen> createState() => _CenterQueueScreenState();
}

class _CenterQueueScreenState extends State<CenterQueueScreen> {
  QueueSummary? _summary;
  List<AppointmentSlot> _slots = const [];
  String? _error;
  bool _loading = true;
  bool _booking = false;
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _wsSub;
  final _notesController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadQueue();
    _connectWebSocket();
  }

  void _connectWebSocket() {
    try {
      _channel = WebSocketChannel.connect(widget.api.wsUriForCenter(widget.center.id));
      _wsSub = _channel!.stream.listen(
        (_) => _loadQueue(),
        onError: (_) {},
      );
    } catch (_) {
      // Live refresh still works manually or via pull-to-refresh.
    }
  }

  Future<void> _loadQueue() async {
    try {
      final results = await Future.wait([
        widget.api.getCenterQueue(widget.center.id),
        widget.api.listSlots(widget.center.id),
      ]);
      if (mounted) {
        setState(() {
          _summary = results[0] as QueueSummary;
          _slots = results[1] as List<AppointmentSlot>;
          _error = null;
          _loading = false;
        });
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _error = err.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _bookToken() async {
    setState(() => _booking = true);
    try {
      final notes = _notesController.text.trim();
      final token = await widget.api.bookToken(
        widget.center.id,
        notes: notes.isEmpty ? null : notes,
      );
      _notesController.clear();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Booked Token #${token.tokenNumber}')),
        );
      }
      await _loadQueue();
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(err.toString())),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _booking = false);
      }
    }
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    _channel?.sink.close();
    _notesController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final summary = _summary;
    return Scaffold(
      appBar: AppBar(title: Text(widget.center.name)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _loadQueue,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: _StatCard(
                              label: 'Waiting',
                              value: '${summary!.waitingCount}',
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: _StatCard(
                              label: 'Open Counters',
                              value: '${summary.openCounters}',
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _notesController,
                        decoration: const InputDecoration(
                          labelText: 'Visit note (optional)',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: _booking ? null : _bookToken,
                        icon: const Icon(Icons.confirmation_number_outlined),
                        label: Text(_booking ? 'Booking...' : 'Book Queue Token'),
                      ),
                      const SizedBox(height: 24),
                      Text(
                        'Now Serving',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (summary.servingTokens.isEmpty)
                        const Text('No token is currently being served.')
                      else
                        ...summary.servingTokens.map(
                          (t) => Card(
                            child: ListTile(
                              leading: CircleAvatar(child: Text('#${t.tokenNumber}')),
                              title: Text('Token #${t.tokenNumber}'),
                              subtitle: Text('Counter ${t.counterId ?? "-"}'),
                            ),
                          ),
                        ),
                      const SizedBox(height: 20),
                      Text(
                        'Appointment Slots',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_slots.isEmpty)
                        const Text('No slots published yet.')
                      else
                        ..._slots.map(
                          (slot) => Card(
                            child: ListTile(
                              title: Text('${slot.slotDate} · ${slot.startTime}-${slot.endTime}'),
                              subtitle: Text(slot.status.toUpperCase()),
                              trailing: slot.status == 'available'
                                  ? FilledButton(
                                      onPressed: () async {
                                        try {
                                          await widget.api.bookSlot(slot.id);
                                          await _loadQueue();
                                        } catch (err) {
                                          if (mounted) {
                                            ScaffoldMessenger.of(context).showSnackBar(
                                              SnackBar(content: Text(err.toString())),
                                            );
                                          }
                                        }
                                      },
                                      child: const Text('Book'),
                                    )
                                  : null,
                            ),
                          ),
                        ),
                      const SizedBox(height: 20),
                      Text(
                        'Waiting Queue',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (summary.waitingTokens.isEmpty)
                        const Text('Queue is empty.')
                      else
                        ...summary.waitingTokens.map(
                          (t) => ListTile(
                            leading: Text('#${t.tokenNumber}'),
                            title: Text('${t.positionAhead ?? 0} ahead'),
                            trailing: Text('~${t.estimatedWaitMinutes ?? 0} min'),
                          ),
                        ),
                    ],
                  ),
                ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;

  const _StatCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: Theme.of(context).textTheme.labelMedium),
            const SizedBox(height: 4),
            Text(
              value,
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
          ],
        ),
      ),
    );
  }
}
