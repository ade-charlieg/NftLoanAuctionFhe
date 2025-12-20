pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract NftLoanAuctionFhe is ZamaEthereumConfig {
    
    struct LoanAuction {
        string nftId;                    
        euint32 encryptedBid;        
        uint256 publicBid;          
        uint256 publicRate;          
        string description;            
        address bidder;               
        uint256 timestamp;             
        uint32 decryptedBid; 
        bool isVerified; 
    }
    

    mapping(string => LoanAuction) public loanAuctions;
    
    string[] public auctionIds;
    
    event LoanAuctionCreated(string indexed auctionId, address indexed bidder);
    event DecryptionVerified(string indexed auctionId, uint32 decryptedBid);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createLoanAuction(
        string calldata auctionId,
        string calldata nftId,
        externalEuint32 encryptedBid,
        bytes calldata inputProof,
        uint256 publicBid,
        uint256 publicRate,
        string calldata description
    ) external {
        require(bytes(loanAuctions[auctionId].nftId).length == 0, "Auction already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedBid, inputProof)), "Invalid encrypted bid");
        
        loanAuctions[auctionId] = LoanAuction({
            nftId: nftId,
            encryptedBid: FHE.fromExternal(encryptedBid, inputProof),
            publicBid: publicBid,
            publicRate: publicRate,
            description: description,
            bidder: msg.sender,
            timestamp: block.timestamp,
            decryptedBid: 0,
            isVerified: false
        });
        
        FHE.allowThis(loanAuctions[auctionId].encryptedBid);
        
        FHE.makePubliclyDecryptable(loanAuctions[auctionId].encryptedBid);
        
        auctionIds.push(auctionId);
        
        emit LoanAuctionCreated(auctionId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata auctionId, 
        bytes memory abiEncodedClearBid,
        bytes memory decryptionProof
    ) external {
        require(bytes(loanAuctions[auctionId].nftId).length > 0, "Auction does not exist");
        require(!loanAuctions[auctionId].isVerified, "Bid already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(loanAuctions[auctionId].encryptedBid);
        
        FHE.checkSignatures(cts, abiEncodedClearBid, decryptionProof);
        
        uint32 decodedBid = abi.decode(abiEncodedClearBid, (uint32));
        
        loanAuctions[auctionId].decryptedBid = decodedBid;
        loanAuctions[auctionId].isVerified = true;
        
        emit DecryptionVerified(auctionId, decodedBid);
    }
    
    function getEncryptedBid(string calldata auctionId) external view returns (euint32) {
        require(bytes(loanAuctions[auctionId].nftId).length > 0, "Auction does not exist");
        return loanAuctions[auctionId].encryptedBid;
    }
    
    function getLoanAuction(string calldata auctionId) external view returns (
        string memory nftId,
        uint256 publicBid,
        uint256 publicRate,
        string memory description,
        address bidder,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedBid
    ) {
        require(bytes(loanAuctions[auctionId].nftId).length > 0, "Auction does not exist");
        LoanAuction storage auction = loanAuctions[auctionId];
        
        return (
            auction.nftId,
            auction.publicBid,
            auction.publicRate,
            auction.description,
            auction.bidder,
            auction.timestamp,
            auction.isVerified,
            auction.decryptedBid
        );
    }
    
    function getAllAuctionIds() external view returns (string[] memory) {
        return auctionIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}