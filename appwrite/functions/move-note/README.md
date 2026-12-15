# move-note

Appwrite Function (`move-note`, Node 22, execute: `users`, scopes: `rows.read`, `rows.write`).
Lets any signed-in user move any Freedom Wall note. It only writes `x_pos`, `y_pos` and `z`,
so a note's text, colour and author can't be changed by anyone but its owner or an admin.
The app calls it when you drag a note that isn't yours; your own notes save directly.
