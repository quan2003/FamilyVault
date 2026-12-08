use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, Vec};

/// 1 FVND (FamilyVault Demo VND) = 1 VND simulated, with 7 Stellar Asset Contract decimals.
pub const FVND_DECIMALS: u32 = 7;
pub const BASE_UNITS_PER_FVND: i128 = 10_000_000;
/// Asia/Ho_Chi_Minh (UTC+7) offset in seconds for consistent monthly accounting epochs.
pub const VN_UTC_OFFSET_SECS: u64 = 25_200;

/// Persistent storage TTL bounds (~1 day threshold, ~30 days max at 5s/ledger).
pub const TTL_BUMP_THRESHOLD: u32 = 17_280;
pub const TTL_BUMP_AMOUNT: u32 = 518_400;

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SubFundCategory {
    Living = 0,
    Education = 1,
    Healthcare = 2,
    Emergency = 3,
    Savings = 4,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ApprovalTier {
    AutoWithinLimit = 0,
    ContributorRequired = 1,
    Consensus2Of3 = 2,
    EmergencyAuto = 3,
    EmergencyOverLimit = 4,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MemberPermissions {
    pub address: Address,
    pub can_contribute: bool,
    pub can_request_spend: bool,
    pub can_approve: bool,
    pub can_emergency_spend: bool,
    pub is_primary_contributor: bool,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultRules {
    pub per_tx_limit: i128,
    pub family_monthly_limit: i128,
    pub emergency_per_tx_limit: i128,
    pub emergency_monthly_limit: i128,
    pub large_spend_threshold: i128,
    pub approval_ttl_secs: u64,
    pub rules_version: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SubFundState {
    pub category: SubFundCategory,
    pub active: bool,
    pub balance: i128,
    pub locked_pending: i128,
    pub monthly_limit: i128,
    pub spent_this_month: i128,
    pub month_epoch: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultMonthlyCounters {
    pub family_spent_this_month: i128,
    pub family_month_epoch: u64,
    pub emergency_spent_this_month: i128,
    pub emergency_month_epoch: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContributionAllocation {
    pub category: SubFundCategory,
    pub amount_vnd: i128,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProposalStatus {
    Pending = 0,
    Approved = 1,
    Executed = 2,
    Rejected = 3,
    Expired = 4,
    Blocked = 5,
    Cancelled = 6,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultRecord {
    pub vault_id: BytesN<32>,
    pub fvnd_asset_sac: Address,
    pub rules: VaultRules,
    pub sub_funds: Vec<SubFundState>,
    pub members: Vec<MemberPermissions>,
    pub total_balance: i128,
    pub contract_version: u32,
    pub initialized: bool,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SpendProposal {
    pub request_id: BytesN<32>,
    pub vault_id: BytesN<32>,
    pub category: SubFundCategory,
    pub requester: Address,
    pub recipient: Address,
    pub amount: i128,
    pub purpose_hash: BytesN<32>,
    pub is_emergency: bool,
    pub tier: ApprovalTier,
    pub rules_version: u32,
    pub required_approvals: u32,
    pub requires_contributor: bool,
    pub eligible_approvers: Vec<Address>,
    pub approvers: Vec<Address>,
    pub rejectors: Vec<Address>,
    pub has_contributor_approval: bool,
    pub status: ProposalStatus,
    pub created_at: u64,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FundTransferProposal {
    pub transfer_id: BytesN<32>,
    pub vault_id: BytesN<32>,
    pub from_category: SubFundCategory,
    pub to_category: SubFundCategory,
    pub requester: Address,
    pub amount: i128,
    pub reason_hash: BytesN<32>,
    pub rules_version: u32,
    pub required_approvals: u32,
    pub requires_contributor: bool,
    pub eligible_approvers: Vec<Address>,
    pub approvers: Vec<Address>,
    pub rejectors: Vec<Address>,
    pub has_contributor_approval: bool,
    pub status: ProposalStatus,
    pub created_at: u64,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RuleUpdateProposal {
    pub proposal_id: BytesN<32>,
    pub vault_id: BytesN<32>,
    pub proposer: Address,
    pub has_rules_update: bool,
    pub new_rules: VaultRules,
    pub has_members_update: bool,
    pub updated_members: Vec<MemberPermissions>,
    pub has_active_funds_update: bool,
    pub updated_active_funds: Vec<bool>,
    pub has_monthly_limits_update: bool,
    pub updated_monthly_limits: Vec<i128>,
    pub rules_version: u32,
    pub required_approvals: u32,
    pub eligible_approvers: Vec<Address>,
    pub approvers: Vec<Address>,
    pub rejectors: Vec<Address>,
    pub status: ProposalStatus,
    pub created_at: u64,
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Vault(BytesN<32>),
    Contribution(BytesN<32>, BytesN<32>),
    MonthlyCounters(BytesN<32>),
    SpendRequest(BytesN<32>, BytesN<32>),
    FundTransfer(BytesN<32>, BytesN<32>),
    RuleUpdate(BytesN<32>, BytesN<32>),
    UpgradeAuthority,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VaultInitializedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    pub fvnd_asset_sac: Address,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MembersUpdatedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContributionRecordedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub contribution_id: BytesN<32>,
    pub contributor: Address,
    pub total_vnd: i128,
    pub base_units: i128,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExpenseProposedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub request_id: BytesN<32>,
    pub requester: Address,
    pub amount: i128,
    pub tier: ApprovalTier,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExpenseVotedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub request_id: BytesN<32>,
    pub voter: Address,
    pub approved: bool,
    pub new_status: ProposalStatus,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExpenseExecutedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub request_id: BytesN<32>,
    pub recipient: Address,
    pub amount: i128,
    pub base_units: i128,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExpenseFinalizedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub request_id: BytesN<32>,
    pub final_status: ProposalStatus,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FundTransferProposedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub transfer_id: BytesN<32>,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FundTransferExecutedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub transfer_id: BytesN<32>,
    pub from_category: SubFundCategory,
    pub to_category: SubFundCategory,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RuleUpdateProposedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub proposal_id: BytesN<32>,
    pub proposer: Address,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RuleUpdateExecutedEvent {
    #[topic]
    pub vault_id: BytesN<32>,
    #[topic]
    pub proposal_id: BytesN<32>,
    pub new_rules_version: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ContractError {
    VaultAlreadyExists = 1,
    VaultNotFound = 2,
    UnauthorizedMember = 3,
    SelfApprovalForbidden = 4,
    DuplicateVote = 5,
    InsufficientAvailableBalance = 6,
    InvalidAmount = 7,
    InvalidAllocationSum = 8,
    ProposalNotFound = 9,
    ProposalNotPending = 10,
    ProposalExpired = 11,
    ProposalAlreadyExecuted = 12,
    EmergencyBudgetExceeded = 13,
    PrimaryContributorRequired = 14,
    SameSubFundTransfer = 15,
    ArithmeticOverflow = 16,
    InvalidVaultSetup = 17,
    InsufficientApprovers = 18,
    DuplicateContribution = 19,
    InactiveSubFund = 20,
    NotEmergencySubFund = 21,
    SameAddressForbidden = 22,
    UpgradeAuthorityNotSet = 23,
    RuleProposalRejected = 24,
    InvalidRulesVersion = 25,
    CannotDeactivateFundedSubFund = 26,
    EmergencySpendForbidden = 27,
}

