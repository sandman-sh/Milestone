// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract MilestoneEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant REVIEW_PERIOD = 3 days;
    IERC20 public token;

    enum Status { AwaitingFunds, Funded, InReview, RevisionRequested, Paid, Refunded }

    struct Project {
        address freelancer;
        address client;
        bytes32 clientSui;
        string title;
    }

    struct Milestone {
        string title;
        string scope;
        uint256 amount;
        uint64 due;
        uint64 reviewEnds;
        Status status;
        bool revisionUsed;
        string feedback;
        uint64 fundedBlock;
        uint64 settledBlock;
    }

    struct Delivery {
        bytes32 fileId;
        string blobId;
        string sealPrefix;
        string sealNonce;
        uint64 submittedAt;
    }

    Project[] private projects;
    mapping(address => uint256[]) private projectIds;
    mapping(uint256 => Milestone[]) private milestones;
    mapping(uint256 => mapping(uint256 => Delivery[])) private deliveries;

    error Unauthorized();
    error InvalidDetails();
    error ActionUnavailable();

    event ProjectCreated(uint256 indexed projectId, address indexed freelancer, address indexed client);
    event RecipientSet(uint256 indexed projectId, bytes32 clientSui);
    event MilestoneAdded(uint256 indexed projectId, uint256 indexed milestoneId);
    event Funded(uint256 indexed projectId, uint256 indexed milestoneId, uint256 amount);
    event Delivered(uint256 indexed projectId, uint256 indexed milestoneId, uint256 version, bytes32 fileId);
    event RevisionRequested(uint256 indexed projectId, uint256 indexed milestoneId);
    event Paid(uint256 indexed projectId, uint256 indexed milestoneId, uint256 amount);
    event Refunded(uint256 indexed projectId, uint256 indexed milestoneId, uint256 amount);

    constructor(IERC20 paymentToken) {
        if (address(paymentToken).code.length == 0) revert InvalidDetails();
        token = paymentToken;
    }

    function createProject(address client, string calldata title, string calldata firstTitle,
        string calldata scope, uint256 amount, uint64 due) external returns (uint256 id) {
        if (client == address(0) || client == msg.sender || bytes(title).length == 0 || bytes(title).length > 96) {
            revert InvalidDetails();
        }
        id = projects.length;
        projects.push(Project(msg.sender, client, bytes32(0), title));
        projectIds[msg.sender].push(id);
        projectIds[client].push(id);
        emit ProjectCreated(id, msg.sender, client);
        _addMilestone(id, firstTitle, scope, amount, due);
    }

    function addMilestone(uint256 id, string calldata title, string calldata scope, uint256 amount, uint64 due) external {
        if (projects[id].freelancer != msg.sender) revert Unauthorized();
        _addMilestone(id, title, scope, amount, due);
    }

    function setRecipient(uint256 id, bytes32 clientSui) external {
        Project storage project = projects[id];
        if (msg.sender != project.client) revert Unauthorized();
        if (clientSui == bytes32(0) || project.clientSui != bytes32(0)) revert InvalidDetails();
        project.clientSui = clientSui;
        emit RecipientSet(id, clientSui);
    }

    function fund(uint256 id, uint256 index) external nonReentrant {
        if (projects[id].client != msg.sender) revert Unauthorized();
        Milestone storage m = milestones[id][index];
        if (m.status != Status.AwaitingFunds || block.timestamp >= m.due) revert ActionUnavailable();
        m.status = Status.Funded;
        m.fundedBlock = uint64(block.number);
        token.safeTransferFrom(msg.sender, address(this), m.amount);
        emit Funded(id, index, m.amount);
    }

    function submitDelivery(uint256 id, uint256 index, bytes32 fileId, string calldata blobId,
        string calldata sealPrefix, string calldata sealNonce) external {
        Project storage project = projects[id];
        if (project.freelancer != msg.sender) revert Unauthorized();
        Milestone storage m = milestones[id][index];
        if ((m.status != Status.Funded && m.status != Status.RevisionRequested) || block.timestamp >= m.due) {
            revert ActionUnavailable();
        }
        if (project.clientSui == bytes32(0) || fileId == bytes32(0) || bytes(blobId).length != 43
            || bytes(sealPrefix).length == 0 || bytes(sealPrefix).length > 256
            || bytes(sealNonce).length == 0 || bytes(sealNonce).length > 256) revert InvalidDetails();
        Delivery[] storage versions = deliveries[id][index];
        if (versions.length > 0 && versions[versions.length - 1].fileId == fileId) revert InvalidDetails();
        versions.push(Delivery(fileId, blobId, sealPrefix, sealNonce, uint64(block.timestamp)));
        m.status = Status.InReview;
        m.reviewEnds = uint64(block.timestamp + REVIEW_PERIOD);
        emit Delivered(id, index, versions.length, fileId);
    }

    function requestRevision(uint256 id, uint256 index, string calldata feedback) external {
        if (projects[id].client != msg.sender) revert Unauthorized();
        Milestone storage m = milestones[id][index];
        if (m.status != Status.InReview || m.revisionUsed || block.timestamp >= m.reviewEnds) revert ActionUnavailable();
        if (bytes(feedback).length == 0 || bytes(feedback).length > 500) revert InvalidDetails();
        m.status = Status.RevisionRequested;
        m.revisionUsed = true;
        m.feedback = feedback;
        uint64 revisionDue = uint64(block.timestamp + REVIEW_PERIOD);
        if (m.due < revisionDue) m.due = revisionDue;
        emit RevisionRequested(id, index);
    }

    function release(uint256 id, uint256 index) external nonReentrant {
        Project storage project = projects[id];
        Milestone storage m = milestones[id][index];
        if (m.status != Status.InReview) revert ActionUnavailable();
        if (msg.sender != project.client && (msg.sender != project.freelancer || block.timestamp < m.reviewEnds)) {
            revert Unauthorized();
        }
        m.status = Status.Paid;
        m.settledBlock = uint64(block.number);
        token.safeTransfer(project.freelancer, m.amount);
        emit Paid(id, index, m.amount);
    }

    function refund(uint256 id, uint256 index) external nonReentrant {
        if (projects[id].client != msg.sender) revert Unauthorized();
        Milestone storage m = milestones[id][index];
        if ((m.status != Status.Funded && m.status != Status.RevisionRequested) || block.timestamp < m.due) {
            revert ActionUnavailable();
        }
        m.status = Status.Refunded;
        m.settledBlock = uint64(block.number);
        token.safeTransfer(msg.sender, m.amount);
        emit Refunded(id, index, m.amount);
    }

    function getProject(uint256 id) external view returns (Project memory, Milestone[] memory) {
        return (projects[id], milestones[id]);
    }

    function getDeliveries(uint256 id, uint256 index) external view returns (Delivery[] memory) {
        return deliveries[id][index];
    }

    function getProjectIds(address account, uint256 offset, uint256 limit) external view returns (uint256[] memory ids, uint256 total) {
        uint256[] storage source = projectIds[account];
        total = source.length;
        if (offset >= total) return (new uint256[](0), total);
        uint256 count = total - offset;
        if (count > limit) count = limit;
        ids = new uint256[](count);
        for (uint256 i; i < count; ++i) ids[i] = source[total - offset - i - 1];
    }

    function _addMilestone(uint256 id, string calldata title, string calldata scope, uint256 amount, uint64 due) private {
        if (bytes(title).length == 0 || bytes(title).length > 96 || bytes(scope).length == 0 || bytes(scope).length > 500
            || amount == 0 || due <= block.timestamp || milestones[id].length >= 25) revert InvalidDetails();
        milestones[id].push(Milestone(title, scope, amount, due, 0, Status.AwaitingFunds, false, "", 0, 0));
        emit MilestoneAdded(id, milestones[id].length - 1);
    }
}
