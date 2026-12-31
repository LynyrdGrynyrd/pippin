# Gate collaboration

Open a project in Pipeline. Under Gate Reviews, choose **Request approval**, write the proposal the reviewer will sign off on, select one reviewer and optionally set a due date. Only one proposal can be pending per project. The reviewer can **Approve proposal** or **Return for changes** with a note. A director can withdraw a request with a reason, including when the reviewer has left. **Request revised approval** starts with the previous text and records a new revision.

An approval covers the submitted text. It never advances the project, records a gate decision, commits resources or blocks a meeting. Record a decision separately with **New Review**. A decision closes the discussion, even when Hold or Recycle leaves the same gate ahead. Earlier discussions remain on the project. Undoing the decision reopens the previous discussion.

- **Add comment** starts a conversation. **Reply** links to the original message. Pick a name in **Mention** to notify someone. Typing a name in the message alone sends no notification.
- **Dashboard → Operating → Review inbox** links directly to outstanding requests, mentions and replies to your proposals. Responding clears the request. Mark a mention or a response as read from the discussion. A revised proposal supersedes the previous response. Due dates use the reader's calendar. Notifications stay in Pippin. No email or outside service is involved.
- **Team mode** uses member accounts. Directors request or withdraw approvals. Directors and evaluators can discuss and mention each other. Only the assigned person can answer, and the requester cannot approve their own proposal. Viewers can read. The picker exposes eligible teammates' names and ids. A teammate's changes appear on refresh or the next background check once editing ends.
- **Browser mode** has one shared local inbox. Enter names by hand. Names are unverified and the person using this browser can record a response for the named reviewer. No notification goes to another device.

## Data and recovery

Format 1.13.0 adds the optional project field `gateDiscussion`. Migration 0068 adds a nullable JSON column and refreshes the project audit trigger. Existing projects load without a discussion. Entries include the gate, previous decision id, author, timestamp and action. The discussion is part of the project and is included in JSON backups. Deleting or replacing the project removes its discussion too.

Team writes append one entry through `PATCH /api/dal/projects/[id]?discussion`. The server checks the project version, current gate and decision, role, author and recipient inside the write transaction. The timestamp must be newer than the saved version and within one minute of server time. Normal project edits, gate decisions and CSV updates must preserve the discussion. A team import, including a browser copy or JSON restore, labels incoming entries **Imported · unverified** and puts them in earlier discussions. Request approval again for any outstanding proposal. A team database backup preserves the active discussion. When restoring JSON into a browser, local assignments resume and team entries stay in the archive because the browser cannot route work to a member account.

If somebody saves first, the open form keeps its text. Read their changes and use **Use latest version** before trying again on the same gate. A response always names its original proposal. Start a new response if the proposal changed. Unsaved text does not survive leaving the page.
