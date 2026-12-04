# Build, QA, and release

## Before a push
1. Run npm ci and npm run check. The deployable artifact is dist/index.html. It can also be opened directly from disk without internet after it is built.
2. Run npm run test:browser in Chrome. This opens a temporary profile, not the owner's browser save.
3. For manual QA, start the shift, get stock, load the mill, collect the output, deliver it, then collect cash. Open and close Production and Upgrades. Verify the four-slot starter tray can stop and restart the mill. Test keyboard, pointer, and touch where available.
4. Confirm no saved games, private machine files, credentials, node_modules, or generated artifacts are staged.

## Production
Push the tested commit to main in the existing GitHub repository. The Git integration builds the existing Vercel project using vercel.json. Do not create a new hosting project or change the public hostname. Once ready, visit https://cnc-ready.vercel.app/ and check the page release marker and playable start screen. At https://cnc-ready.vercel.app/?test=1 the title becomes TEST_OK when the isolated in-browser checks pass. This test page does not read or write a player's game save.

## Rollback
If production fails, choose the last known healthy production deployment in the same Vercel project and roll back there. Revert the faulty code with a normal Git commit before the next deployment. Do not rewrite main.
