import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Target, Info, Activity } from 'lucide-react';
import Map2D from './Map2D';

interface MapAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  mapName: string;
}

export default function MapAnalysisModal({ isOpen, onClose, mapName }: MapAnalysisModalProps) {
  // Mock data for global map analysis
  const mockEvents = Array.from({ length: 40 }).map(() => ({
    type: 'kill' as const,
    x: (Math.random() - 0.5) * 4000,
    y: (Math.random() - 0.5) * 4000,
    team: Math.random() > 0.5 ? 'CT' as const : 'T' as const,
    isHeadshot: Math.random() > 0.8
  }));

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6 md:p-12">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/90 backdrop-blur-3xl"
          />
          
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative w-full max-w-7xl h-full max-h-[90vh] glass-heavy rounded-[4rem] border border-white/10 overflow-hidden flex flex-col md:flex-row"
          >
             <div className="absolute top-8 right-8 z-50">
                <button 
                   onClick={onClose}
                   className="p-4 bg-white/5 hover:bg-accent hover:text-black rounded-2xl transition-[background-color,color,transform] duration-150 ease-out active:scale-95 border border-white/10"
                >
                   <X size={24} />
                </button>
             </div>

             {/* Left Side: Map */}
             <div className="flex-1 p-8 md:p-12">
                <Map2D mapName={mapName} events={mockEvents} className="w-full h-full" />
             </div>

             {/* Right Side: Info */}
             <div className="w-full md:w-96 p-12 bg-white/[0.02] border-l border-white/5 flex flex-col space-y-12 overflow-y-auto custom-scrollbar">
                <div>
                   <span className="text-accent font-black tracking-[0.5em] text-[11px] uppercase italic mb-4 block">SECTOR_DATA_LOG</span>
                   <h2 className="text-6xl font-display text-white uppercase italic tracking-tighter mb-4">{mapName.replace('de_', '')}</h2>
                   <p className="text-white/30 text-sm leading-relaxed italic">Real-time geospatial intelligence gathering from global matchmaking nodes.</p>
                </div>

                <div className="space-y-6">
                   <div className="flex items-center gap-4 text-accent">
                      <Activity size={16} />
                      <span className="text-[11px] font-black uppercase tracking-widest italic">Live Heatmap Status</span>
                   </div>
                   <div className="grid grid-cols-2 gap-4">
                      <StatBox label="HOT_ZONES" value="12" />
                      <StatBox label="WIN_RATE" value="48.2%" />
                      <StatBox label="ADR_AVG" value="84" />
                      <StatBox label="UTIL_EFF" value="92%" />
                   </div>
                </div>

                <div className="flex-1 space-y-8">
                   <div className="flex items-center gap-4 text-white/40">
                      <Target size={16} />
                      <span className="text-[11px] font-black uppercase tracking-widest italic">Choke Point Analysis</span>
                   </div>
                   <div className="space-y-4">
                      <ChokePoint name="Middle_Connector" status="HIGH_LETHALITY" color="red" />
                      <ChokePoint name="Apartment_Entry" status="STABLE_CONTROL" color="accent" />
                      <ChokePoint name="Bomb_Site_A" status="CONTENTIOUS" color="blue" />
                   </div>
                </div>

                <button className="w-full py-6 bg-accent text-black font-black rounded-3xl text-[12px] tracking-[0.2em] italic uppercase hover:scale-105 transition-transform shadow-2xl">
                   EXPORT_TACTICAL_PDF
                </button>
             </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function StatBox({ label, value }: { label: string, value: string }) {
   return (
      <div className="p-6 bg-white/[0.03] border border-white/5 rounded-[2rem] flex flex-col items-center">
         <span className="text-[11px] font-bold text-white/40 uppercase tracking-widest mb-2">{label}</span>
         <span className="text-2xl font-display text-white italic">{value}</span>
      </div>
   );
}

function ChokePoint({ name, status, color }: { name: string, status: string, color: string }) {
   return (
      <div className="flex items-center justify-between p-4 rounded-xl hover:bg-white/5 transition-colors cursor-default group">
         <span className="text-[11px] font-bold text-white/60 group-hover:text-white transition-colors uppercase italic">{name}</span>
         <div className={`text-[8px] font-black px-3 py-1 rounded-full border border-${color === 'accent' ? 'accent' : color === 'red' ? 'red-500' : 'blue-500'}/20 text-${color === 'accent' ? 'accent' : color === 'red' ? 'red-400' : 'blue-400'}`}>
            {status}
         </div>
      </div>
   );
}
