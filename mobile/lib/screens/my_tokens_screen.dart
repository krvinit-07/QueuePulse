import 'package:flutter/material.dart';

import '../models/queue_models.dart';
import '../services/api_client.dart';

class MyTokensScreen extends StatefulWidget {
  final QueuePulseApiClient api;

  const MyTokensScreen({super.key, required this.api});

  @override
  State<MyTokensScreen> createState() => _MyTokensScreenState();
}

class _MyTokensScreenState extends State<MyTokensScreen> {
  late Future<List<QueueToken>> _tokensFuture;

  @override
  void initState() {
    super.initState();
    _tokensFuture = widget.api.getMyTokens();
  }

  Future<void> _refresh() async {
    setState(() {
      _tokensFuture = widget.api.getMyTokens();
    });
    await _tokensFuture;
  }

  Future<void> _cancel(int tokenId) async {
    try {
      await widget.api.cancelToken(tokenId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Token cancelled')),
        );
      }
      await _refresh();
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(err.toString())),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: FutureBuilder<List<QueueToken>>(
        future: _tokensFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return ListView(
              padding: const EdgeInsets.all(24),
              children: [Text('Error loading tokens: ${snapshot.error}')],
            );
          }
          final tokens = snapshot.data ?? const [];
          if (tokens.isEmpty) {
            return ListView(
              padding: const EdgeInsets.all(24),
              children: const [Text('You have not booked any queue tokens yet.')],
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: tokens.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final token = tokens[index];
              final isWaiting = token.status == 'waiting';
              return Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Token #${token.tokenNumber}',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          Chip(label: Text(token.status.toUpperCase())),
                        ],
                      ),
                      if (isWaiting) ...[
                        const SizedBox(height: 6),
                        Text(
                          '${token.positionAhead ?? 0} ahead · ~${token.estimatedWaitMinutes ?? 0} min wait',
                        ),
                      ],
                      if (token.notes != null && token.notes!.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text('Note: ${token.notes}'),
                      ],
                      if (isWaiting) ...[
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton(
                            onPressed: () => _cancel(token.id),
                            child: const Text('Cancel Token'),
                          ),
                        ),
                      ],
                    ],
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
