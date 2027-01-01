# YAWF privacy policy

YAWF is an unofficial desktop client for WhatsApp Web maintained by [Wahid7852](https://github.com/Wahid7852). The policy covers YAWF 3.2.0 and features added in later builds.

## WhatsApp and network connections

YAWF opens [WhatsApp Web](https://web.whatsapp.com/) in Electron to display your chats, contacts, and media. When you send a message or make a call, WhatsApp handles delivery. WhatsApp and its service providers process your account and activity under the [WhatsApp privacy policy](https://www.whatsapp.com/legal/privacy-policy). The YAWF maintainer runs no messaging server or analytics service for the app.

WhatsApp Web connects to WhatsApp and Meta services, including media hosts. When you open an external link, its destination can receive your visit in your browser.

GitHub hosts YAWF’s downloads, source code and issue tracker. GitHub handles your visits and submissions under its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Anyone can read public issues.

## What stays on your device

YAWF keeps data in its local application folder. On Windows this is normally `%APPDATA%\YAWF`. On Linux it is normally `~/.config/YAWF` or `~/.config/yawf`. Named profiles use separate subfolders under `profiles`.

- **Session and settings.** Electron stores WhatsApp Web’s cookies, session and site data, and cached content. YAWF stores preferences so they survive restarts. Builds with app lock save a salted passphrase hash. The app lock hides the window. Anyone with access to your operating system account’s files can still read the app data.
- **Scheduled messages and snippets.** If your build supports scheduling, YAWF saves the chat, message text, send time and delivery status on disk. It saves snippets in preferences. When the message is due, YAWF sends it to the selected chat through WhatsApp Web.
- **Automation settings.** When configured, YAWF stores API key identifiers, hashes and settings, plus webhook URLs, filters, headers and signing secrets. The profile’s local JSON file includes webhook secrets and custom headers. Treat that folder and its backups as sensitive.
- **Logs.** The optional API audit log records request metadata such as time, route, IP address, key identifier and response status. If you enable body logging, the audit log also saves request contents, which can include message text or other sensitive information. Builds with diagnostic logging also store local app logs.

## Optional automation and sharing

The automation API and the WhatsApp bridge are off by default. The API listens on the local machine by default. If you change its bind address or give someone a key, authorized API clients can get the information exposed by that key’s permissions.

If you configure a webhook, YAWF sends selected events to the URL you provide. Depending on the event, the webhook can send message text, sender or recipient identifiers, status and media metadata. The service at that address decides how it handles and retains the data. Use HTTPS and destinations you trust. Disable or remove webhooks to stop their deliveries, and turn off the bridge or API when you no longer need them.

## Retention and deletion

Signing out ends the linked session. Preferences and other local files can persist until you clear them. Cancel pending scheduled messages in the queue and delete saved snippets in Preferences where those features are available. The scheduler keeps up to 50 completed entries when it saves the queue. Revoke API keys and remove webhooks from the API Dashboard. API audit logs rotate at about 10 MiB with up to three older files. Disabling body logging affects future entries.

To remove retained local data, sign out of WhatsApp Web, quit YAWF fully, and delete the profile’s application data or individual logs. Deleting the application folder resets its sessions, settings and queues. Uninstalling can leave the data folder behind. To revoke the linked session from another device, use **Linked devices** in WhatsApp. To remove data from backups or a webhook service, delete those copies separately. WhatsApp, recipients, and webhook services manage their own copies.

For privacy questions, email [wahidzk0091@gmail.com](mailto:wahidzk0091@gmail.com). Share only the details needed to explain the issue.
