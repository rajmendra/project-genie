import { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';

const BranchContext = createContext();

export const useBranch = () => useContext(BranchContext);
const allGyms = { _id: 'ALL', name: 'All gyms', code: 'ALL' };

export function BranchProvider({ children }) {
  const { partner } = useAuth();
  const [selectedBranch, setSelectedBranch] = useState(null);

  useEffect(() => {
    if (!partner?.branches?.length) {
      setSelectedBranch(null);
      return;
    }

    const savedBranchId = localStorage.getItem(`selectedBranch:${partner._id}`);
    const savedBranch = savedBranchId === 'ALL' ? allGyms : partner.branches.find((branch) => branch._id === savedBranchId);
    setSelectedBranch((current) => (
      (current?._id === 'ALL' ? allGyms : partner.branches.find((branch) => branch._id === current?._id))
      || savedBranch
      || partner.branches[0]
    ));
  }, [partner]);

  useEffect(() => {
    if (partner?._id && selectedBranch?._id) {
      localStorage.setItem(`selectedBranch:${partner._id}`, selectedBranch._id);
    }
  }, [partner?._id, selectedBranch?._id]);

  return (
    <BranchContext.Provider value={{ selectedBranch, setSelectedBranch, branches: partner?.branches || [], allGyms }}>
      {children}
    </BranchContext.Provider>
  );
}
