![Milestone banner with the purple invoice mascot, Arc Testnet, and Morse + Walrus](docs/milestone-banner.png)

# Milestone

Milestone gives freelancers and clients a shared workspace for scope, delivery, and payment. Clients fund one milestone at a time with USDC on Arc. Freelancers submit encrypted files through Morse on Walrus. Each payout can be traced back to the milestone and its delivery history.

[Features](#what-you-can-do) · [Transaction records](#verified-testnet-flow) · [Architecture](#architecture) · [Deployment](#configuration-and-deployment)

## What you can do

| Freelancer | Client | Both roles |
| --- | --- | --- |
| Set up projects, quote milestones, and share invites | Fund milestones with Arc Testnet USDC | See project status, wallet balance, and actions due |
| Upload encrypted deliverables and submit revisions | Decrypt files, request one revision, and approve payment | Search projects, export deadlines to a calendar, and download payment receipts |
| Claim payment after an unanswered three-day review | Claim a refund after an unmet delivery deadline | Browse delivery versions and open the corresponding Arc and Sui records |

## Verified testnet flow

One live milestone was funded on Arc Testnet. Its file was encrypted and published to Walrus through Morse, decrypted by a separate recipient wallet, and approved for payout. These links are the records from that run.

| Step | Evidence |
| --- | --- |
| Escrow deployment | [Milestone escrow on Arc Testnet](https://explorer.testnet.arc.io/address/0x155b7ca4abfd1a6f8cf49c31783dd2c9048b6429) |
| Client funds the milestone | [Arc funding transaction](https://explorer.testnet.arc.io/tx/0x050865c4103eca3e02baa6d9c2655ec388d5409cca7b310b2dbbb809baa94c31) |
| Freelancer submits the encrypted file | [Morse delivery record on Sui Testnet](https://testnet.suivision.xyz/object/0xccd2ec6b7caa46f0fea976c91281147d23e13a96526c766d1698840dfeb5007a) |
| Client approves and pays | [Arc payout transaction](https://explorer.testnet.arc.io/tx/0x80f51ca7c265f45282ecb1b728f28671982750b698a7d03ef52d1a9bf145dd6b) |

Paste the Morse file ID from the table into **Look up a Morse delivery** on the homepage to verify its public metadata. The encrypted file contents require an authorized Sui wallet. The post-login **Switch to Mainnet** control selects Arc Mainnet and the corresponding Sui and Walrus mainnet services. The complete payment and encrypted delivery sequence in the table was run on testnet.

## Using Milestone

### Wallet requirements

- **Arc payments** use two distinct EVM wallet addresses, one for the client and one for the freelancer. Get Arc Testnet USDC from the [Circle faucet](https://faucet.circle.com/). The client needs enough for the milestone and network fees.
- **Private deliveries** use Sui Testnet wallets. The client links the wallet that should receive the file. The freelancer’s upload wallet needs test SUI for gas and test WAL for storage. See the [Walrus Testnet funding guide](https://docs.wal.app/docs/getting-started).

### Walk through a project

1. Connect as the freelancer. Choose **New project**, enter the client’s Arc address, and set the first milestone’s scope, amount, and due date. Copy the project invite.
2. Open the invite with the client’s Arc wallet. Choose **Link Sui wallet**, then **Fund**. Confirm the USDC allowance and the escrow deposit in your wallet.
3. Return as the freelancer and select **Submit a delivery**. Upload a file of up to 25 MB through Morse, then sign the Arc transaction that attaches it to the milestone. If you decline that Arc signature, you can retry with the stored file.
4. As the client, open the delivery and decrypt it with the linked Sui wallet. Request a revision or select **Approve & pay**. Both parties can open the Arc receipts or export them as JSON.

## Architecture

```mermaid
flowchart LR
    F[Freelancer] --> UI[Milestone workspace]
    C[Client] --> UI
    UI -->|EVM wallet signs payments and project updates| A[Arc Testnet USDC escrow]
    UI -->|Sui wallet signs file operations| M[Morse on Sui Testnet]
    M -->|Stores encrypted files| W[Walrus Testnet]
    M -->|Authorizes recipients| S[Seal]
    UI -->|Attaches the Morse record ID to a milestone| A
```

The frontend uses React, Vite, and Viem. [MilestoneEscrow.sol](contracts/MilestoneEscrow.sol) enforces project roles, funding, deadlines, review, refunds, and payout. Morse manages file records, Walrus stores the encrypted bytes, and Seal controls who can decrypt them. Users sign transactions with their own wallets.

### Escrow rules and data visibility

- A funded milestone can be refunded after its deadline if no delivery is in review. Each delivery starts a three-day review. The client can request one revision during that period, which gives the freelancer at least three days to resubmit. After the review period ends, the freelancer can claim payment if the delivery is still in review.
- Arc records the delivery reference and the payout. The client is responsible for checking the file and approving the work. Project titles, milestone scope, revision notes, filenames, and payment history are public. File contents are encrypted for the uploader and the linked client wallet.
- The app requests 53 Walrus storage epochs on testnet and four on mainnet. Leases can expire and testnet can reset. Download any deliverable you need to retain.

## Configuration and deployment

[`.env.example`](.env.example) documents the optional Vite settings. The defaults work for the public testnet deployment.

| Variable | Purpose |
| --- | --- |
| `VITE_ESCROW_ADDRESS` | Select an Arc Testnet escrow built from this contract version. The shared deployment is used by default. |
| `VITE_ARC_RPC` | Override the Arc Testnet RPC endpoint. |
| `VITE_SUI_RPC` | Override the Sui Testnet gRPC endpoint used by Morse. |
| `VITE_ARC_MAINNET_RPC` | Override the Arc Mainnet RPC endpoint. Defaults to `https://rpc.mainnet.arc.io`. |
| `VITE_SUI_MAINNET_RPC` | Override the Sui Mainnet gRPC endpoint used by Morse. |
| `VITE_MAINNET_ESCROW_ADDRESS` | Select an existing Arc Mainnet escrow built from the same contract version. If empty, mainnet shows escrow setup. |
| `VITE_MAINNET_SEAL_PROXY_URL` | HTTPS base URL of an authenticated proxy for Mysten’s Mainnet Seal committee. The URL is public. Keep its provider credential on the server. |

To deploy a personal testnet escrow, open `/#/app?setup=1` and sign the deployment with a funded Arc Testnet wallet. Share invites from the same app URL so clients open the correct project and escrow.

### Mainnet setup

1. Obtain a credential for Mysten’s Mainnet Seal committee and configure a backend proxy for `https://seal-aggregator-mainnet.mystenlabs.com`. Forward the SDK’s `POST /v1/fetch_key` request and response, and attach the credential at the proxy. Restrict access and apply rate limits to that endpoint. If it is hosted on another origin, allow the app’s origin and the request headers used by the Seal SDK in its CORS policy. Set only the proxy URL in `VITE_MAINNET_SEAL_PROXY_URL`.
2. Set `VITE_MAINNET_ESCROW_ADDRESS` to the matching deployed contract or use **Deploy mainnet escrow** after connecting a funded Arc Mainnet wallet. Deploying and transacting on mainnet use real USDC. Encrypted uploads use real SUI and WAL.
3. Connect a wallet, select **Switch to Mainnet**, and approve the network switch. Mainnet balances, escrows, invites, and files are separate from testnet. The app keeps new mainnet project and funding actions disabled while no Seal proxy is configured.

Deploy with Node.js 22.12 or later. Run `npm ci` to install dependencies, `npm run build` to compile the contract and frontend, and publish `dist/` as the static asset directory.
