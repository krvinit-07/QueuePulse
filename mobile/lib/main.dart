import 'package:flutter/material.dart';

import 'models/queue_models.dart';
import 'screens/auth_screen.dart';
import 'screens/centers_screen.dart';
import 'screens/my_tokens_screen.dart';
import 'services/api_client.dart';

void main() {
  runApp(const QueuePulseApp());
}

class QueuePulseApp extends StatefulWidget {
  const QueuePulseApp({super.key});

  @override
  State<QueuePulseApp> createState() => _QueuePulseAppState();
}

class _QueuePulseAppState extends State<QueuePulseApp> {
  final _api = QueuePulseApiClient();
  AppUser? _user;
  bool _initializing = true;
  int _tabIndex = 0;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    await _api.loadSavedToken();
    if (_api.token != null) {
      try {
        final me = await _api.getMe();
        if (mounted) {
          setState(() {
            _user = me;
            _initializing = false;
          });
          return;
        }
      } catch (_) {
        await _api.logout();
      }
    }
    if (mounted) {
      setState(() => _initializing = false);
    }
  }

  Future<void> _logout() async {
    await _api.logout();
    setState(() {
      _user = null;
      _tabIndex = 0;
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'QueuePulse',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0D9488)),
        useMaterial3: true,
      ),
      home: _initializing
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : _user == null
              ? AuthScreen(
                  api: _api,
                  onAuthenticated: (user) => setState(() => _user = user),
                )
              : Scaffold(
                  appBar: AppBar(
                    title: Text(_tabIndex == 0 ? 'Service Centers' : 'My Tokens'),
                    actions: [
                      IconButton(
                        tooltip: 'Sign out',
                        onPressed: _logout,
                        icon: const Icon(Icons.logout),
                      ),
                    ],
                  ),
                  body: _tabIndex == 0
                      ? CentersScreen(api: _api)
                      : MyTokensScreen(api: _api),
                  bottomNavigationBar: NavigationBar(
                    selectedIndex: _tabIndex,
                    onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
                    destinations: const [
                      NavigationDestination(
                        icon: Icon(Icons.storefront_outlined),
                        label: 'Centers',
                      ),
                      NavigationDestination(
                        icon: Icon(Icons.confirmation_number_outlined),
                        label: 'My Tokens',
                      ),
                    ],
                  ),
                ),
    );
  }
}
