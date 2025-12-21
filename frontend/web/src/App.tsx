import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface NFTLoanAuction {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  imageUrl: string;
  duration: number;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [auctions, setAuctions] = useState<NFTLoanAuction[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingAuction, setCreatingAuction] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newAuctionData, setNewAuctionData] = useState({ 
    name: "", 
    loanAmount: "", 
    duration: "7",
    description: "",
    imageUrl: "" 
  });
  const [selectedAuction, setSelectedAuction] = useState<NFTLoanAuction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDuration, setFilterDuration] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({
    totalAuctions: 0,
    totalVolume: 0,
    avgLoanAmount: 0,
    verifiedCount: 0
  });
  const [showFAQ, setShowFAQ] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      try {
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize]);

  useEffect(() => {
    const loadData = async () => {
      setIsRefreshing(true);
      try {
        const contract = await getContractReadOnly();
        if (!contract) {
          setAuctions([]);
          return;
        }
        const businessIds = await contract.getAllBusinessIds();
        const auctionsList: NFTLoanAuction[] = [];
        let totalVolume = 0;
        let verifiedCount = 0;
        
        for (const businessId of businessIds) {
          try {
            const businessData = await contract.getBusinessData(businessId);
            const loanAmount = Number(businessData.publicValue1) || 0;
            const duration = Number(businessData.publicValue2) || 7;
            
            totalVolume += loanAmount;
            if (businessData.isVerified) verifiedCount++;
            
            auctionsList.push({
              id: businessId,
              name: businessData.name,
              encryptedValue: businessId,
              publicValue1: loanAmount,
              publicValue2: duration,
              description: businessData.description,
              creator: businessData.creator,
              timestamp: Number(businessData.timestamp),
              isVerified: businessData.isVerified,
              decryptedValue: Number(businessData.decryptedValue) || 0,
              imageUrl: `https://picsum.photos/seed/${businessId}/400/300`,
              duration: duration,
              status: businessData.isVerified ? "active" : "pending"
            });
          } catch (e) {
            console.error('Error loading business data:', e);
          }
        }
        
        setAuctions(auctionsList);
        setStats({
          totalAuctions: auctionsList.length,
          totalVolume,
          avgLoanAmount: auctionsList.length > 0 ? totalVolume / auctionsList.length : 0,
          verifiedCount
        });
      } catch (e) {
        console.error('Failed to load data:', e);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "Failed to load data" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
        setAuctions([]);
      } finally { 
        setIsRefreshing(false);
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createAuction = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingAuction(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating auction with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const loanAmount = parseInt(newAuctionData.loanAmount) || 0;
      const duration = parseInt(newAuctionData.duration) || 7;
      const businessId = `nft-loan-${Date.now()}`;
      
      const encryptedResult = await encrypt(await contract.getAddress(), address, loanAmount);
      
      const tx = await contract.createBusinessData(
        businessId,
        newAuctionData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        loanAmount,
        duration,
        newAuctionData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting..." });
      await tx.wait();
      
      setUserHistory(prev => [...prev, `Created auction: ${newAuctionData.name}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Auction created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      setShowCreateModal(false);
      setNewAuctionData({ 
        name: "", 
        loanAmount: "", 
        duration: "7",
        description: "",
        imageUrl: "" 
      });
      
      const loadData = async () => {
        setIsRefreshing(true);
        try {
          const contract = await getContractReadOnly();
          if (!contract) return;
          const businessIds = await contract.getAllBusinessIds();
          const auctionsList: NFTLoanAuction[] = [];
          let totalVolume = 0;
          let verifiedCount = 0;
          
          for (const businessId of businessIds) {
            try {
              const businessData = await contract.getBusinessData(businessId);
              const loanAmount = Number(businessData.publicValue1) || 0;
              const duration = Number(businessData.publicValue2) || 7;
              
              totalVolume += loanAmount;
              if (businessData.isVerified) verifiedCount++;
              
              auctionsList.push({
                id: businessId,
                name: businessData.name,
                encryptedValue: businessId,
                publicValue1: loanAmount,
                publicValue2: duration,
                description: businessData.description,
                creator: businessData.creator,
                timestamp: Number(businessData.timestamp),
                isVerified: businessData.isVerified,
                decryptedValue: Number(businessData.decryptedValue) || 0,
                imageUrl: `https://picsum.photos/seed/${businessId}/400/300`,
                duration: duration,
                status: businessData.isVerified ? "active" : "pending"
              });
            } catch (e) {
              console.error('Error loading business data:', e);
            }
          }
          
          setAuctions(auctionsList);
          setStats({
            totalAuctions: auctionsList.length,
            totalVolume,
            avgLoanAmount: auctionsList.length > 0 ? totalVolume / auctionsList.length : 0,
            verifiedCount
          });
        } catch (e) {
          console.error('Failed to load data:', e);
        } finally { 
          setIsRefreshing(false);
        }
      };
      loadData();
      
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingAuction(false); 
    }
  };

  const handleDecryptClick = async (auctionId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setIsRefreshing(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      const businessData = await contractRead.getBusinessData(auctionId);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(auctionId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        await contractWrite.getAddress(),
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(auctionId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      setUserHistory(prev => [...prev, `Decrypted auction: ${auctionId}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false);
    }
  };

  const filteredAuctions = auctions.filter(auction => {
    const matchesSearch = auction.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         auction.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesDuration = filterDuration === "all" || 
                          (filterDuration === "short" && auction.duration <= 7) ||
                          (filterDuration === "medium" && auction.duration > 7 && auction.duration <= 30) ||
                          (filterDuration === "long" && auction.duration > 30);
    const matchesStatus = filterStatus === "all" || auction.status === filterStatus;
    return matchesSearch && matchesDuration && matchesStatus;
  });

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (contract) {
        const available = await contract.isAvailable();
        if (available) {
          setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
          setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        }
      }
    } catch (e) {
      console.error('Error checking availability:', e);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading NFT Loan Auction...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Confidential NFT Loan Auction</h1>
          <p>FHE Encrypted Bidding Marketplace</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Auction
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="sidebar">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search auctions..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          
          <div className="filter-section">
            <h3>Filters</h3>
            <div className="filter-group">
              <label>Duration</label>
              <select value={filterDuration} onChange={(e) => setFilterDuration(e.target.value)}>
                <option value="all">All Durations</option>
                <option value="short">Short (≤7 days)</option>
                <option value="medium">Medium (8-30 days)</option>
                <option value="long">Long (>30 days)</option>
              </select>
            </div>
            
            <div className="filter-group">
              <label>Status</label>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            
            <button onClick={handleCheckAvailable} className="check-btn">
              Check Contract
            </button>
            
            <button onClick={() => setShowFAQ(!showFAQ)} className="faq-btn">
              {showFAQ ? "Hide FAQ" : "Show FAQ"}
            </button>
          </div>
          
          {showFAQ && (
            <div className="faq-section">
              <h3>FAQ</h3>
              <div className="faq-item">
                <strong>What is FHE?</strong>
                <p>Fully Homomorphic Encryption allows computation on encrypted data.</p>
              </div>
              <div className="faq-item">
                <strong>How are bids encrypted?</strong>
                <p>All bids are encrypted using FHE and only revealed upon decryption.</p>
              </div>
              <div className="faq-item">
                <strong>Is my data private?</strong>
                <p>Yes, all sensitive data remains encrypted during processing.</p>
              </div>
            </div>
          )}
          
          <div className="user-history">
            <h3>Your History</h3>
            {userHistory.length === 0 ? (
              <p>No history yet</p>
            ) : (
              <ul>
                {userHistory.slice(-5).map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        
        <div className="content-area">
          <div className="stats-grid">
            <div className="stat-card">
              <h3>Total Auctions</h3>
              <div className="stat-value">{stats.totalAuctions}</div>
            </div>
            <div className="stat-card">
              <h3>Total Volume</h3>
              <div className="stat-value">{stats.totalVolume} ETH</div>
            </div>
            <div className="stat-card">
              <h3>Avg Loan</h3>
              <div className="stat-value">{stats.avgLoanAmount.toFixed(1)} ETH</div>
            </div>
            <div className="stat-card">
              <h3>Verified</h3>
              <div className="stat-value">{stats.verifiedCount}</div>
            </div>
          </div>
          
          <div className="auctions-grid">
            {filteredAuctions.length === 0 ? (
              <div className="no-auctions">
                <p>No auctions found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Auction"}
                </button>
              </div>
            ) : (
              filteredAuctions.map((auction) => (
                <div className="auction-card" key={auction.id}>
                  <div className="auction-image">
                    <img src={auction.imageUrl} alt={auction.name} />
                    <div className={`auction-status ${auction.status}`}>{auction.status}</div>
                  </div>
                  <div className="auction-info">
                    <h3>{auction.name}</h3>
                    <p>{auction.description}</p>
                    <div className="auction-details">
                      <div className="detail">
                        <span>Loan Amount:</span>
                        <strong>{auction.publicValue1} ETH</strong>
                      </div>
                      <div className="detail">
                        <span>Duration:</span>
                        <strong>{auction.duration} days</strong>
                      </div>
                      <div className="detail">
                        <span>Creator:</span>
                        <strong>{auction.creator.substring(0, 6)}...{auction.creator.substring(38)}</strong>
                      </div>
                    </div>
                    <div className="auction-actions">
                      {auction.isVerified ? (
                        <button className="decrypt-btn verified">
                          ✅ Verified: {auction.decryptedValue} ETH
                        </button>
                      ) : (
                        <button 
                          className={`decrypt-btn ${!isConnected ? 'disabled' : ''}`}
                          onClick={() => handleDecryptClick(auction.id)}
                          disabled={!isConnected || isRefreshing}
                        >
                          {isRefreshing ? "Processing..." : "🔓 Verify with FHE"}
                        </button>
                      )}
                      <button 
                        className="details-btn"
                        onClick={() => setSelectedAuction(auction)}
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create NFT Loan Auction</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Loan amount encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>NFT Name *</label>
                <input 
                  type="text" 
                  value={newAuctionData.name} 
                  onChange={(e) => setNewAuctionData({...newAuctionData, name: e.target.value})} 
                  placeholder="Enter NFT name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Loan Amount (ETH) *</label>
                <input 
                  type="number" 
                  value={newAuctionData.loanAmount} 
                  onChange={(e) => setNewAuctionData({...newAuctionData, loanAmount: e.target.value})} 
                  placeholder="Enter loan amount..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Duration (days) *</label>
                <select 
                  value={newAuctionData.duration} 
                  onChange={(e) => setNewAuctionData({...newAuctionData, duration: e.target.value})}
                >
                  <option value="7">7 days</option>
                  <option value="14">14 days</option>
                  <option value="30">30 days</option>
                  <option value="60">60 days</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newAuctionData.description} 
                  onChange={(e) => setNewAuctionData({...newAuctionData, description: e.target.value})} 
                  placeholder="Enter description..." 
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createAuction} 
                disabled={creatingAuction || isEncrypting || !newAuctionData.name || !newAuctionData.loanAmount} 
                className="submit-btn"
              >
                {creatingAuction || isEncrypting ? "Encrypting..." : "Create Auction"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedAuction && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Auction Details</h2>
              <button onClick={() => setSelectedAuction(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-image">
                  <img src={selectedAuction.imageUrl} alt={selectedAuction.name} />
                </div>
                <div className="detail-info">
                  <h3>{selectedAuction.name}</h3>
                  <p>{selectedAuction.description}</p>
                  
                  <div className="detail-row">
                    <div className="detail-item">
                      <span>Loan Amount:</span>
                      <strong>{selectedAuction.publicValue1} ETH</strong>
                    </div>
                    <div className="detail-item">
                      <span>Duration:</span>
                      <strong>{selectedAuction.duration} days</strong>
                    </div>
                    <div className="detail-item">
                      <span>Status:</span>
                      <strong className={`status-${selectedAuction.status}`}>{selectedAuction.status}</strong>
                    </div>
                    <div className="detail-item">
                      <span>Creator:</span>
                      <strong>{selectedAuction.creator.substring(0, 6)}...{selectedAuction.creator.substring(38)}</strong>
                    </div>
                    <div className="detail-item">
                      <span>Created:</span>
                      <strong>{new Date(selectedAuction.timestamp * 1000).toLocaleDateString()}</strong>
                    </div>
                  </div>
                  
                  <div className="fhe-status">
                    <h4>FHE Encryption Status</h4>
                    {selectedAuction.isVerified ? (
                      <div className="verified-badge">
                        ✅ Verified on-chain: {selectedAuction.decryptedValue} ETH
                      </div>
                    ) : (
                      <div className="encrypted-badge">
                        🔐 Encrypted with FHE
                      </div>
                    )}
                  </div>
                  
                  {!selectedAuction.isVerified && isConnected && (
                    <button 
                      className="decrypt-btn-large"
                      onClick={() => handleDecryptClick(selectedAuction.id)}
                      disabled={isRefreshing}
                    >
                      {isRefreshing ? "Processing..." : "Decrypt with FHE"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;