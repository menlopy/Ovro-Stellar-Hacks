use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum OvroError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    Unauthorized = 3,
    LicenseAlreadyExists = 4,
    LicenseNotFound = 5,
    LicenseNotActive = 6,
    LicenseExpired = 7,
    InvalidCommissionBps = 8,
    InvalidExpiration = 9,
    EscrowAlreadyExists = 10,
    EscrowNotFound = 11,
    EscrowAlreadySettled = 12,
    InvalidAmount = 13,
    AllocationMismatch = 14,
    AttestationAlreadyExists = 15,
    AttestationNotFound = 16,
}
