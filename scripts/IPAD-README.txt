JoeNotes for iPad — local web build

This package contains the complete JoeNotes web app and handwriting notebook editor.
It has not been published or deployed. No personal notes are included.

To install on an iPad, serve this folder from a stable HTTPS address reachable by
the iPad. Open that address in Safari, then Share > Add to Home Screen. Let the
first online launch finish before using it offline. localhost on a Mac is only
a Mac preview: an iPad's localhost refers to the iPad itself. Opening index.html
directly in Files is not an installed web app and cannot prepare offline storage.

Notes and notebooks save automatically to this app address's local IndexedDB database.
Supabase sync is available from Workspace settings when a Supabase project and
account are connected. Offline changes stay local until sync can run again.
Keep an editable workspace backup before clearing Safari data, changing the
hosting address or removing the Home Screen app. Safari and Home Screen app
storage may be separate, so use editable backups when transferring between them.

The service worker caches both editors, handwriting tools and bundled fonts.
Supabase requests are not cached. Updates wait until writing windows close;
JoeNotes does not automatically reload in the middle of writing.
