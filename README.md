![Milestone banner with the purple invoice mascot, Arc Testnet, and Morse + Walrus](docs/milestone-banner.png)

# Milestone

Milestone gives freelancers and clients a shared workspace for scope, delivery, and payment. Clients fund one milestone at a time with USDC on Arc. Freelancers submit encrypted files through Morse on Sui and Walrus Mainnet. Each payout can be traced back to the milestone and its delivery history.

[Features](#what-you-can-do) · [Transaction records](#verified-testnet-flow) · [Architecture](#architecture) · [Deployment](#configuration-and-deployment)

## What you can do

| Freelancer | Client | Both roles |
| --- | --- | --- |
| Set up projects, quote milestones, and share invites | Fund milestones with USDC on Arc | See project status, wallet balance, and actions due |
| Upload encrypted deliverables and submit revisions | Decrypt files, request one revision, and approve payment | Search projects, export deadlines to a calendar, and download payment receipts |
| Send the key for a specific version | Open the file and save a key backup from chat | Chat privately in real time with typing indicators and read receipts |
| Claim payment after an unanswered three-day review | Claim a refund after an unmet delivery deadline | Browse delivery versions and open the corresponding Arc and Sui records |

## Arc Mainnet deployment

Milestone uses [one shared escrow](https://explorer.arc.io/address/0x0506C220344F9507Dc3e540D4BF01B456428669f) for all Arc Mainnet projects. Clients and freelancers can connect directly. The [deployment transaction](https://explorer.arc.io/tx/0x861abebb21302f2984495efab4d4668bad6f28f11afa855b1af1357fd88acb45) was confirmed in block 36,206,020 on chain 5042. The [deployment record](src/shared-arc.json) ships with the app.

## Verified testnet flow

One live milestone was funded on Arc Testnet. Its file was encrypted and published to Walrus through Morse, decrypted by a separate recipient wallet, and approved for payout. These links are the records from that run.

| Step | Evidence |
| --- | --- |
| Escrow deployment | [Milestone escrow on Arc Testnet](https://explorer.testnet.arc.io/address/0x155b7ca4abfd1a6f8cf49c31783dd2c9048b6429) |
| Client funds the milestone | [Arc funding transaction](https://explorer.testnet.arc.io/tx/0x050865c4103eca3e02baa6d9c2655ec388d5409cca7b310b2dbbb809baa94c31) |
| Freelancer submits the encrypted file | [Morse delivery record on Sui Testnet](https://testnet.suivision.xyz/object/0xccd2ec6b7caa46f0fea976c91281147d23e13a96526c766d1698840dfeb5007a) |
| Client approves and pays | [Arc payout transaction](https://explorer.testnet.arc.io/tx/0x80f51ca7c265f45282ecb1b728f28671982750b698a7d03ef52d1a9bf145dd6b) |

The table documents the earlier Testnet implementation. To inspect that delivery, open **Look up a Morse delivery**, choose **Sui Testnet** and paste the file ID. The legacy reader still uses the original Seal policy. These transactions do not verify a paid Mainnet upload.

## Using Milestone

### Wallet requirements

- **Arc payments** use two distinct EVM wallet addresses, one for the client and one for the freelancer. Arc Mainnet is the default. Both wallets need real USDC for network fees, and the client also needs the milestone amount. For test payments, select **Switch to Arc Testnet** and get test USDC from the [Circle faucet](https://faucet.circle.com/).
- **New deliveries** use Morse on Sui Mainnet and Walrus Mainnet, including when Arc uses test USDC. The client links a Sui address as the public recipient. The freelancer needs real SUI for gas and relay fees and WAL for storage. [Walrus network and fee reference](https://docs.wal.app/docs/network-reference).

### Walk through a project

1. Connect as the freelancer. Choose **New project**, enter the client’s Arc address, and set the first milestone’s scope, amount, and due date. Copy the project invite.
2. Open the invite with the client’s Arc wallet. Choose **Link Sui wallet**, then **Fund**. Confirm the USDC allowance and the escrow deposit in your wallet.
3. Return as the freelancer, select **Submit a delivery**, and choose a file up to 25 MB. Save the unique delivery key file before uploading. Confirm the Mainnet storage transactions. Milestone reads the Morse record and checks the downloaded ciphertext against its local SHA-256 digest before requesting the Arc signature. If you decline the Arc signature, post the stored record again without paying for another upload.
4. Open **Project chat** on both sides and sign the free wallet message. When both participants are online, choose **Send delivery key** beside the version and confirm **Send key to client**. If you reopened the project, select the saved key so Milestone can verify it against the encrypted file first.
5. As the client, select **Save key backup** and **Decrypt & download** in chat. You can also reopen a delivery with the matching key file or code. Inspect the work before requesting a revision or selecting **Approve & pay**. Both parties can preview and download a PNG receipt with the exact USDC amount, transaction history, and a QR code for Arc Explorer.

## Project chat

Each participant signs a four-hour session tied to the site, Arc network, escrow, project and both wallet addresses. Milestone verifies both signatures and encrypts messages and key cards end to end over WebRTC. Chat requires no transaction, application database or additional environment variables.

Both participants must join the same project on the same site at the same time. There is no offline inbox. [PeerJS](https://peerjs.com/server/getting-started) provides public signaling to establish the connection. A direct connection can expose your IP address to the other participant. If a network blocks WebRTC, use a trusted encrypted channel to send the saved key file.

The browser stores up to 100 recent text messages encrypted in IndexedDB alongside a device key. Anyone with access to the browser profile may be able to access this data. Use **Chat settings → Clear my text history** on a shared device. Key cards stay in memory for the project session. Save a backup for each version before leaving. Never put keys in project notes, revision requests, or shared URLs.

## Architecture

```mermaid
flowchart LR
    F[Freelancer] --> UI[Milestone workspace]
    C[Client] --> UI
    UI -->|EVM wallet signs payments and project updates| A[Arc Mainnet USDC escrow]
    UI -->|Sui wallet signs file operations| M[Morse on Sui Mainnet]
    M -->|Stores encrypted files| W[Walrus Mainnet]
    F -->|Sends the version key in encrypted project chat| C
    UI -->|Attaches the Morse record ID to a milestone| A
```

The frontend uses React, Vite, and Viem. [MilestoneEscrow.sol](contracts/MilestoneEscrow.sol) enforces project roles, funding, deadlines, review, refunds, and payout. The browser encrypts the original filename and file bytes with AES-256-GCM before submitting ciphertext through Morse. Each version has a random key and a fresh 96-bit nonce. The Arc chain, escrow address, project, milestone and linked Sui address are authenticated with the file. The existing escrow stores a public format marker and nonce in its two legacy Seal fields. Users sign transactions with their own wallets.

### Escrow rules and data visibility

- A funded milestone can be refunded after its deadline if no delivery is in review. Each delivery starts a three-day review. The client can request one revision during that period, which gives the freelancer at least three days to resubmit. After the review period ends, the freelancer can claim payment if the delivery is still in review.
- Arc records the delivery reference and the payout. The client is responsible for checking the file and approving the work. Project titles, milestone scope, revision notes, wallet addresses, encrypted file sizes and payment history are public. The Sui recipient tag identifies the intended client. Anyone with the key and public delivery data can decrypt the file. Wallet access cannot recover lost keys.
- The app requests four Walrus Mainnet epochs (about eight weeks). Storage expires. Download any deliverable you need to retain.

## Configuration and deployment

[`.env.example`](.env.example) documents the optional Vite settings. No environment variables or Enoki credentials are required for the default configuration. Arc starts on Mainnet. Switching to Arc Testnet changes payments and project records only. New invites include the Arc network. Older Testnet invites keep their original network. All new deliveries use real SUI and WAL.

| Variable | Purpose |
| --- | --- |
| `VITE_ESCROW_ADDRESS` | Select an Arc Testnet escrow built from this contract version. The shared deployment is used by default. |
| `VITE_ARC_RPC` | Override the Arc Testnet RPC endpoint. |
| `VITE_SUI_RPC` | Override the Sui Testnet gRPC endpoint for older deliveries. |
| `VITE_ARC_MAINNET_RPC` | Override the Arc Mainnet RPC endpoint. Defaults to `https://rpc.mainnet.arc.io`. |
| `VITE_SUI_MAINNET_RPC` | Override the Sui Mainnet gRPC endpoint used by Morse. |
| `VITE_MAINNET_ESCROW_ADDRESS` | Override the shared Arc Mainnet escrow in `src/shared-arc.json` with a matching deployment. |

### Shared Arc Mainnet escrow

All Mainnet users share one escrow. The workspace checks the contract code and USDC address and rejects invitations to other Mainnet contracts. Payments remain disabled until a shared address is configured.

The shared contract is already deployed. The operator command `npm run deploy:arc` reports the existing address when a deployment is recorded. For a separate installation with an empty deployment record, the command opens a local signing service. Review the wallet’s final fee before signing. The tool verifies the transaction, deployed bytecode and token before recording the public address and transaction hash in `src/shared-arc.json`. Publish a new build with that file. No wallet secrets belong in the project or hosting settings.

If the verification step was interrupted, run `npm run deploy:arc -- <transaction-hash>` to verify the existing transaction without deploying again. Check the escrow rules before using real funds. The contract checks delivery reference formats but cannot verify whether the client received a working key or a valid deliverable.

Deploy with Node.js 22.12 or later. Run `npm ci` to install dependencies, `npm run build` to compile the contract and frontend, and publish `dist/` as the static asset directory.
