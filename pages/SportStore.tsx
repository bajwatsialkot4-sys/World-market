
import React, { useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MessageCircle,
  ShieldCheck,
  Globe,
  Award,
  Users,
  X,
  Maximize2,
  ZoomIn,
  Info,
  Search,
  ChevronDown,
  MapPin,
  Layers,
  Package,
  ArrowRight,
  CheckCircle2,
  FileText
} from 'lucide-react';
import { ADMIN_WHATSAPP } from '../constants';
import { getWhatsAppLink } from '../services/routingUtils';
import SEO from '../components/SEO';
import {
  SampleOrderModal,
  BulkQuoteModal,
  PrefillProductContext
} from '../components/ManufacturerRequestModals';
import {
  BULK_DISCOUNT_TIERS,
  MANUFACTURING_SERVICES,
  MANUFACTURING_STEPS,
  TARGET_MARKETS
} from '../utils/manufacturerData';
import heroStudioImg from '../src/assets/images/manufacturer_hero_sialkot_1797669488052.jpg';
import sublimationImg from '../src/assets/images/mfg_sublimation_print_1797669488195.jpg';
import sampleInspectionImg from '../src/assets/images/mfg_sample_inspection_1797669489120.jpg';
import bulkDispatchImg from '../src/assets/images/mfg_bulk_dispatch_1797669487276.jpg';

const SportStore: React.FC = () => {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);

  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [modalPrefill, setModalPrefill] = useState<PrefillProductContext | null>(null);
  const catalogRef = useRef<HTMLDivElement | null>(null);

  const openSampleModal = (prefill?: PrefillProductContext) => {
    setModalPrefill(prefill || null);
    setIsSampleModalOpen(true);
  };

  const openBulkModal = (prefill?: PrefillProductContext) => {
    setModalPrefill(prefill || null);
    setIsBulkModalOpen(true);
  };

  const scrollToCatalog = (categoryId?: string) => {
    if (categoryId) {
      setActiveCategory(categoryId);
    }
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const categories = [
    {
      id: "t-shirts",
      title: "T-Shirts",
      description: "Custom Full Sublimated Shirts. 100% moisture management / antimicrobial performance fabric. Available in all sizes (S to 7XL). Premium quality, breathable, long-lasting prints. Perfect for all sports teams worldwide.",
      sizeInfo: "Sizes: S to 7XL. Standard athletic fit. Custom sizing available upon request.",
      colorNote: "Note: Any color combination or custom pattern can be manufactured.",
      price: 22,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961389/IMG-20260329-WA0006_ztxqy5.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961392/IMG-20260329-WA0001_w6wv6h.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961393/IMG-20260329-WA0002_pk31td.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961397/IMG-20260329-WA0000_muyyzt.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961401/IMG-20260329-WA0003_hmkv8s.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961380/IMG-20260329-WA0005_jib82r.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961382/IMG-20260329-WA0004_ygusyt.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961377/IMG-20260329-WA0011_dx4dhm.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961374/IMG-20260329-WA0008_ud3qrb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961372/IMG-20260329-WA0007_hrkpww.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961367/IMG-20260329-WA0010_xnferi.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961368/IMG-20260329-WA0012_yarsvd.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961371/IMG-20260329-WA0009_istzgx.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961273/IMG-20260329-WA0043_ylbill.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961283/IMG-20260329-WA0042_piep4a.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961284/IMG-20260329-WA0039_l06lho.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961251/IMG-20260329-WA0049_vxtobb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961258/IMG-20260329-WA0045_kzx4nl.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961260/IMG-20260329-WA0044_kmeqez.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961250/IMG-20260329-WA0018_uxs5h8.jpg"
      ]
    },
    {
      id: "hoodies",
      title: "Hoodies",
      description: "Premium Branded Hoodies. Heavyweight fleece fabric for maximum warmth and comfort. Durable stitching and high-quality finishes.",
      sizeInfo: "Sizes: S to 5XL. Relaxed fit. Ribbed cuffs and waistband.",
      colorNote: "Available in solid colors and custom sublimated designs.",
      price: 50,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960832/IMG-20260329-WA0166_ok6rhn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960835/IMG-20260329-WA0168_ivlybd.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960848/IMG-20260329-WA0163_glsfak.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960853/IMG-20260329-WA0162_f4arjo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960854/IMG-20260329-WA0164_pmff1o.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960855/IMG-20260329-WA0167_vez3fj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961238/IMG-20260329-WA0056_rcfzbo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961240/IMG-20260329-WA0051_gbziqz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961243/IMG-20260329-WA0058_oo3h01.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961246/IMG-20260329-WA0054_tmc0td.jpg"
      ]
    },
    {
      id: "shorts",
      title: "Shorts",
      description: "Athletic Performance Shorts. Lightweight, quick-dry fabric with reinforced seams. Ideal for intense training and matches.",
      sizeInfo: "Sizes: S to 4XL. Elastic waistband with internal drawstring.",
      colorNote: "Custom team colors and logos available.",
      price: 30,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961152/IMG-20260329-WA0080_qplop8.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961156/IMG-20260329-WA0084_fd4hmp.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961166/IMG-20260329-WA0078_afxatg.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961169/IMG-20260329-WA0079_uzhxvo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961169/IMG-20260329-WA0076_k0jgjc.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961135/IMG-20260329-WA0085_ktcwb9.jpg"
      ]
    },
    {
      id: "joggers",
      title: "Joggers or Sweatpants",
      description: "Premium Comfort Joggers. Soft fleece interior with a durable outer shell. Perfect for warm-ups, training, or casual athletic wear.",
      sizeInfo: "Sizes: S to 5XL. Tapered fit with adjustable drawstring.",
      colorNote: "Available in multiple solid colors and custom side-stripe designs.",
      price: 40,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961095/IMG-20260329-WA0103_qfh2o8.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961098/IMG-20260329-WA0101_j0znnv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961110/IMG-20260329-WA0100_qajbtl.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961099/IMG-20260329-WA0102_obpt6s.jpg"
      ]
    },
    {
      id: "basketball",
      title: "Basketball Uniforms",
      description: "Elite Basketball Uniforms. Professional grade moisture-wicking fabric. Full sublimation printing for vibrant, permanent team colors.",
      sizeInfo: "Sizes: Youth to Adult 7XL. Pro-cut and standard fit.",
      colorNote: "Custom team branding, names, and numbers included.",
      price: 40,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314404/IMG-20260403-WA0005_apw7wk.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314404/IMG-20251004-WA0021_rcxkag.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314470/IMG_20260404_122022_478_pvfm5r.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314470/IMG_20260404_122913_340_byllke.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314470/IMG_20260404_121458_602_oviyaj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314471/IMG_20260404_130428_754_suuztm.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314471/IMG_20260404_121448_613_gpspoc.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314463/IMG_20260329_234621_277_qpj8ae.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314465/IMG_20260404_125733_655_r4rsoe.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314468/IMG_20260404_125948_358_h9jofr.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314469/IMG_20260404_125921_272_xdqdxk.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314469/IMG_20260404_124106_119_uwddik.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314462/IMG_20260329_234726_136_i38d03.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314462/IMG_20260329_234635_096_amgs8y.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314463/IMG_20260329_234630_259_bmzljp.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314463/IMG_20260329_234626_676_n0us3z.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314462/IMG_20260329_234639_600_nntqmd.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314451/FB_IMG_1770050000637_n03fid.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314453/FB_IMG_1770049999983_ffucos.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314458/IMG_20260404_120737_313_va0thn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314458/IMG_20260404_120747_489_qzk3hl.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314461/IMG_20260404_120643_641_cbzcy3.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314436/FB_IMG_1724001557965_pmehfk.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314444/FB_IMG_1738162597321_dnsfd3.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314449/FB_IMG_1770050014238_bs34sy.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314450/FB_IMG_1770050013005_nrxgwv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314450/FB_IMG_1770050001847_qz2ybs.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960800/IMG-20260329-WA0176_dzneee.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960809/IMG-20260329-WA0172_sqgmzv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960814/IMG-20260329-WA0171_qqn1mi.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960819/IMG-20260329-WA0173_t5tbdx.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960830/IMG-20260329-WA0174_xmko3h.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960791/IMG-20260329-WA0177_u11taw.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960795/IMG-20260329-WA0178_1_zcboez.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960798/IMG-20260329-WA0179_bxzxuj.jpg"
      ]
    },
    {
      id: "american-football",
      title: "American Football",
      description: "Heavy-Duty American Football Jerseys. Reinforced stitching and durable, breathable mesh. Designed for maximum impact and performance.",
      sizeInfo: "Sizes: S to 7XL. Custom fit for pads.",
      colorNote: "Full sublimation printing for unlimited design options.",
      price: 30,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314440/FB_IMG_1724666104998_n8sgfo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314441/FB_IMG_1724665865425_uuaqlv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314441/FB_IMG_1724665878357_gn9smm.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314447/FB_IMG_1733158448323_ue2nli.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314473/IMG_20260404_130207_508_gxclti.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314424/FB_IMG_1684161955191_g7yjep.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314424/FB_IMG_1684161957207_vfjbry.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314430/received_935060828488839_zp3pck.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314432/received_999978364926997_kn4rb0.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314439/FB_IMG_1724666109368_amyy7e.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314421/FB_IMG_1680141621885_dnkjks.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314421/FB_IMG_1684162002489_vpxqqj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314421/FB_IMG_1684161999209_qy3f6s.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314423/FB_IMG_1684161966590_oblaus.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314423/FB_IMG_1684161961512_rm9az7.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314417/IMG-20231201-WA0079_c6c3ql.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314418/IMG_20231207_152917_195_z9c21i.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314420/FB_IMG_1680141652449_eq94vw.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314420/FB_IMG_1680141643468_gsjjkf.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314421/FB_IMG_1680141630592_lb6je5.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314415/IMG-20231201-WA0072_stewkq.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314415/IMG-20231201-WA0083_ypmqie.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314416/IMG-20231201-WA0082_uhvzl0.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314416/IMG-20231201-WA0081_esn52c.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314416/IMG-20231201-WA0080_nbhqiy.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314413/IMG-20231201-WA0077_dpy8xg.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314413/IMG-20231201-WA0076_fbl4fn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314414/IMG-20231201-WA0074_ly4e5o.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314414/IMG-20231201-WA0071_hyicnu.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314414/IMG-20231201-WA0073_ddb9qq.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/Gemini_Generated_Image_yub0zyub0zyub0zy_2_fvk1c4.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/7321103b-f6ea-4cd7-97f4-9aaa3dbb41d7_e9xrjd.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/7f4d8cb2-20a7-454c-9e23-263d09cc8393_f8ju6r.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149146/images_3_knk6qn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149146/Gemini_Generated_Image_yub0zyub0zyub0zy_1_k0kmlg.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/download_itof1q.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149152/c3d27860-7da5-4c75-ada8-5566a4ff6607_sfsq7j.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/images_1_d8ajjf.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149147/images_nyvdwy.jpg"
      ]
    },
    {
      id: "ice-hockey",
      title: "Ice Hockey",
      description: "Professional Ice Hockey Jerseys. Heavyweight, durable fabric built for the rink. Full sublimation for permanent, vibrant team graphics.",
      sizeInfo: "Sizes: S to 7XL. Oversized fit for equipment.",
      colorNote: "Custom designs and numbering available.",
      price: 40,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314451/IMG_20241102_105026_390_mtigej.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314455/IMG_20241102_105036_900_hswasz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314456/IMG_20241102_105032_036_zfg38b.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314456/IMG_20241102_105034_085_afcltx.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314457/IMG_20241102_105029_502_dhvbvn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314404/IMG-20251004-WA0021_rcxkag.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314404/IMG_20241118_080307_060_zzkm0e.webp",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314427/Iowa_Dogfish_Ice_Hockey_Jersey_etxfvt.png",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149159/cffb7619-ded1-4c8c-85b4-3377f7479a67_y1trgy.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149159/ec56e344-00cb-4a41-a925-5d5af138e3ac_bbc2d9.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149158/975bb564-80fc-489d-ac4a-a86fb9192abb_bbb8vb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149157/152ec69a-1fbf-4fd3-b184-02c284b89e6d_ti6n56.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149156/eff0c5c9-ab21-4a84-9537-d6481ddf6fba_zppu35.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149162/add53e4b-e08b-41d9-9e1a-9d6b08245299_odqp43.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149161/dd17f6cd-571e-446f-ad45-952d4842db2a_ndpit0.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149161/30c28daf-ea24-41e4-84c2-92cfa2c9f800_rd4pwu.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149161/3607d31f-f87d-414c-9269-0b76777d8e1f_l0nq1i.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149163/a58225c6-6e81-408d-a819-80693862aebc_gywz9c.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149164/f48b3f7a-a487-483d-9569-dd1cfd5b8f02_qicbp6.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149152/Gemini_Generated_Image_yub0zyub0zyub0zy_3_n49z8n.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149152/Gemini_Generated_Image_yub0zyub0zyub0zy_4_r8j9u2.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149152/Gemini_Generated_Image_yub0zyub0zyub0zy_5_m1v3p4.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149152/Gemini_Generated_Image_yub0zyub0zyub0zy_6_q7k8l9.jpg"
      ]
    },
    {
      id: "baseball-bats",
      title: "Baseball Bats",
      description: "Professional Grade Baseball Bats. Balanced for power and precision. Available in various weights and lengths for elite performance.",
      sizeInfo: "Sizes: 31\" to 34\". Custom weight drops available.",
      colorNote: "Premium finish with custom grip options.",
      price: 150,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960700/IMG-20260331-WA0008_zeiemi.jpg"
      ]
    },
    {
      id: "baseball",
      title: "Baseball Jerseys",
      description: "Custom Baseball Jerseys. High-quality materials for peak performance on the diamond. Full sublimation printing.",
      sizeInfo: "Jerseys: S to 7XL. Pro-cut and standard fit.",
      colorNote: "Unlimited design possibilities. Match your team's exact branding.",
      price: 35,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960774/IMG-20260331-WA0005_nqzk64.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960776/IMG-20260331-WA0006_kxswgs.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960779/IMG-20260331-WA0004_aav3gq.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960780/IMG-20260331-WA0003_o8je2k.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960795/IMG-20260331-WA0002_dpyvz8.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960761/IMG-20260331-WA0007_pywcoz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960765/IMG-20260331-WA0008_dijbqz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149216/Gemini_Generated_Image_96bxvd96bxvd96bx_amsbbi.png",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149219/4fe70d5f-1738-461d-ad7d-c1250ab268cf_hmceok.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149225/Gemini_Generated_Image_9gmjgc9gmjgc9gmj_hm8thv.png",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149219/Gemini_Generated_Image_ddqesaddqesaddqe_hp1dnu.png",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149225/Gemini_Generated_Image_1x7s311x7s311x7s_kzkm3k.png",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149210/4d51148e-ce06-4509-9fc2-8f26947aba47_ito0mc.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149214/7e8765aa-b380-425a-a0e1-277cbcabf763_qtfm5v.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775149214/597a9cde-7f92-4ebe-a109-8fdc16b66602_xbyak1.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314437/FB_IMG_1730732342446_iefc6v.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314437/FB_IMG_1730732094177_vcvpuu.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314446/FB_IMG_1737742141579_byhget.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314445/FB_IMG_1737742150992_mwincn.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314472/IMG_20260404_130328_277_kyppmp.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314428/received_1163404058060735_drd6qv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314429/received_1031690138739014_ymcxbv.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314431/received_1189840408903186_qfu91u.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314432/received_1191430735234039_ktixp1.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314436/received_391719473688861_ewynh2.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314405/facebook_-7131438102794016324_jpg_oxupdb.webp",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314426/received_1206655383734790_agerl0.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314427/FB_IMG_1684162012389_ogg4jz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1775314427/received_858109183161447_pvp6wd.jpg"
      ]
    },
    {
      id: "caps",
      title: "Caps & Headwear",
      description: "Custom Branded Caps. High-quality embroidery and durable materials. Perfect for teams, fans, and corporate branding.",
      sizeInfo: "Sizes: One size fits most (Adjustable). Structured and unstructured options.",
      colorNote: "Available in multiple colorways with custom logo placement.",
      price: 30,
      images: [
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961041/IMG-20260329-WA0119_ws0icb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961050/IMG-20260329-WA0114_kp2v8q.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961049/IMG-20260329-WA0116_pndnb3.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961050/IMG-20260329-WA0112_pp3m6e.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961066/IMG-20260329-WA0113_efnujj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961021/IMG-20260329-WA0125_p2bl6o.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961030/IMG-20260329-WA0115_disphb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961038/IMG-20260329-WA0120_sxw9n1.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961039/IMG-20260329-WA0118_rqylia.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961040/IMG-20260329-WA0117_azcjio.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961010/IMG-20260329-WA0123_nvgdls.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961011/IMG-20260329-WA0124_mnaer3.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961014/IMG-20260329-WA0126_gkpujp.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961017/IMG-20260329-WA0122_tbeg7d.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774961018/IMG-20260329-WA0121_q4denz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960982/IMG-20260329-WA0130_er5i2m.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960989/IMG-20260329-WA0129_z8k7wk.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960992/IMG-20260329-WA0134_kfyanj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960992/IMG-20260329-WA0131_hzzut9.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960994/IMG-20260329-WA0127_aexm3r.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960960/IMG-20260329-WA0137_o0ozhx.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960967/IMG-20260329-WA0136_bcmggp.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960969/IMG-20260329-WA0133_gpur8o.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960982/IMG-20260329-WA0128_u37hpi.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960976/IMG-20260329-WA0132_tekted.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960953/IMG-20260329-WA0138_l77ia7.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960954/IMG-20260329-WA0140_o8kkp9.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960957/IMG-20260329-WA0141_qkrkjq.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960958/IMG-20260329-WA0135_nhcqhb.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960928/IMG-20260329-WA0145_hiebug.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960937/IMG-20260329-WA0143_qkhutk.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960937/IMG-20260329-WA0144_kgyzcm.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960948/IMG-20260329-WA0139_jnnes3.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960948/IMG-20260329-WA0142_reargj.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960908/IMG-20260329-WA0149_sdfs85.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960909/IMG-20260329-WA0151_ttyer7.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960916/IMG-20260329-WA0147_lurhzy.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960918/IMG-20260329-WA0148_zggf6w.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960920/IMG-20260329-WA0146_wrhkxt.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960884/IMG-20260329-WA0155_wlkpvo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960884/IMG-20260329-WA0153_m3mcww.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960888/IMG-20260329-WA0159_xktvrz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960893/IMG-20260329-WA0157_yhqnxo.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960857/IMG-20260329-WA0160_dhkdzz.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960864/IMG-20260329-WA0158_tp7sks.jpg",
        "https://res.cloudinary.com/dc0ytviey/image/upload/v1774960868/IMG-20260329-WA0156_wdrvjk.jpg"
      ]
    },
  ];

  const handleWhatsAppOrder = (productName: string) => {
    const message = `Hello, I am interested in ordering the ${productName} from your Sport Store. Please provide more details.`;
    window.location.href = getWhatsAppLink(ADMIN_WHATSAPP, message);
  };

  const filteredCategories = useMemo(() => {
    return categories
      .filter(cat => activeCategory === 'all' || cat.id === activeCategory)
      .map(cat => {
        if (!searchQuery.trim()) return cat;
        const searchTerms = searchQuery.toLowerCase().trim().split(/\s+/);
        const filteredImages = cat.images.filter((_, idx) => {
          const itemName = `${cat.title} Design #${idx + 1}`.toLowerCase();
          return searchTerms.every(term => itemName.includes(term) || cat.title.toLowerCase().includes(term));
        });
        return { ...cat, images: filteredImages };
      })
      .filter(cat => cat.images.length > 0);
  }, [searchQuery, activeCategory]);

  const craftsmanshipCards = [
    {
      image: sublimationImg,
      title: 'Custom Sublimation & Embroidery',
      caption: 'Full-color athletic panel printing, thread-matched embroidery, and fabric swatch review before production.'
    },
    {
      image: sampleInspectionImg,
      title: 'Individual Sample Development',
      caption: 'Check stitching, sizing, GSM weight, and logo placement on a physical sample before scaling to bulk.'
    },
    {
      image: bulkDispatchImg,
      title: 'Export Packing & Global Dispatch',
      caption: 'Folded, polybagged, and carton-packed shipments prepared for international buyers worldwide.'
    }
  ];

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900">
      <SEO
        title="Custom Sportswear & Clothing Manufacturer | Sialkot, Pakistan"
        description="W LORD MARKET is a direct sportswear and clothing manufacturer in Sialkot, Pakistan serving B2B buyers in the US, UK, Europe, Middle East, and worldwide. Order individual samples or request bulk manufacturing quotes."
      />

      {/* Preserved Floating WhatsApp Button */}
      <motion.button
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        whileHover={{ scale: 1.06 }}
        onClick={() => handleWhatsAppOrder('General Manufacturing Inquiry')}
        aria-label="Contact W LORD MARKET via WhatsApp"
        className="fixed bottom-5 right-5 sm:bottom-7 sm:right-7 z-40 bg-emerald-600 text-white p-3.5 sm:p-4 rounded-full shadow-2xl flex items-center justify-center hover:bg-emerald-700 transition-colors min-h-[52px] min-w-[52px]"
      >
        <MessageCircle size={26} />
      </motion.button>

      {/* Hero Section — Official B2B Manufacturer Page */}
      <header className="relative bg-slate-950 text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={heroStudioImg}
            alt="W LORD MARKET sportswear and apparel manufacturing workshop"
            className="w-full h-full object-cover object-center opacity-55"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/88 to-slate-950/45" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 lg:py-28">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-400 mb-5">
              <MapPin size={14} className="shrink-0" />
              Sialkot, Pakistan • Direct Sportswear &amp; Apparel Manufacturer
            </p>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="text-3xl sm:text-5xl lg:text-6xl font-black uppercase tracking-tight leading-[1.06] text-white"
            >
              Custom Sportswear &amp; Clothing Manufacturing for Global Brands
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 }}
              className="mt-5 text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl font-normal"
            >
              Factory-direct team uniforms, custom apparel, private label branding, individual samples, and bulk manufacturing — exporting from Sialkot to buyers in the United States, United Kingdom, Europe, Middle East, and worldwide.
            </motion.p>

            {/* Primary Dual CTAs: Sample Order vs Bulk Manufacturing Quote */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18 }}
              className="mt-8 flex flex-col sm:flex-row gap-3.5"
            >
              <button
                type="button"
                onClick={() => openSampleModal()}
                className="min-h-[52px] px-7 bg-white hover:bg-slate-100 text-slate-950 font-black uppercase tracking-wider text-xs sm:text-sm rounded-xl inline-flex items-center justify-center gap-2.5 shadow-xl transition-colors"
              >
                <Layers size={18} className="text-slate-900" />
                Order a Sample
              </button>
              <button
                type="button"
                onClick={() => openBulkModal()}
                className="min-h-[52px] px-7 bg-blue-600 hover:bg-blue-500 text-white font-black uppercase tracking-wider text-xs sm:text-sm rounded-xl inline-flex items-center justify-center gap-2.5 shadow-xl shadow-blue-900/40 transition-colors"
              >
                <Package size={18} />
                Request Bulk Order Quote
              </button>
            </motion.div>

            {/* Quiet market line */}
            <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-300">
              <span className="text-slate-400 uppercase tracking-widest text-[10px]">Serving Buyers In</span>
              {TARGET_MARKETS.map((market) => (
                <span key={market} className="inline-flex items-center gap-1.5">
                  <Globe size={12} className="text-blue-400" />
                  {market}
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Clean Value Strip */}
      <section className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-bold uppercase tracking-wider text-slate-700">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
            <span>Direct Sialkot Factory</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Layers size={18} className="text-blue-600 shrink-0" />
            <span>Individual Samples Available</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Award size={18} className="text-amber-600 shrink-0" />
            <span>Private Label &amp; Branding</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Users size={18} className="text-slate-800 shrink-0" />
            <span>Team &amp; Wholesale Orders</span>
          </div>
        </div>
      </section>

      {/* Sample Order vs Bulk Manufacturing Order — Two Clear Paths */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700 mb-2">
            Start Your Manufacturing Inquiry
          </p>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-slate-950">
            Two Dedicated Paths for International Buyers
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
            Whether you want to test a single custom garment first or request a quotation for a bulk team or private label run, submit your brief directly to our team. Neither request charges your card or creates a confirmed paid order.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Path A: Sample Order */}
          <div className="border border-slate-200 bg-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-sm hover:border-slate-400 transition-colors">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="w-11 h-11 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center">
                  <Layers size={22} />
                </div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                  Option A • Evaluation
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-950">
                Sample Order Request
              </h3>
              <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                Order an individual product sample to review fabric handfeel, stitching, fit, and custom logo execution without committing to a bulk order.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>Choose category, product reference, size, color, and fabric preference</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>Upload logo artwork or reference images directly (or paste a link)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>Saved in our system with a unique Request ID + ready WhatsApp summary</span>
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => openSampleModal()}
              className="mt-7 w-full min-h-[48px] bg-slate-950 hover:bg-slate-800 text-white rounded-xl font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              Order a Sample
              <ArrowRight size={16} />
            </button>
          </div>

          {/* Path B: Bulk Manufacturing Quote */}
          <div className="border border-blue-200 bg-blue-50/40 rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-sm hover:border-blue-500 transition-colors">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center">
                  <Package size={22} />
                </div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-blue-700">
                  Option B • Production
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-950">
                Bulk Manufacturing Order
              </h3>
              <p className="mt-2.5 text-sm text-slate-700 leading-relaxed">
                Request a tailored B2B quotation for teams, clubs, clothing brands, distributors, or private label collections across multiple styles.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-blue-700 shrink-0 mt-0.5" />
                  <span>Add multiple product styles with per-style quantities and size breakdown</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-blue-700 shrink-0 mt-0.5" />
                  <span>Specify printing, embroidery, private labels, tags, packaging &amp; destination</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-blue-700 shrink-0 mt-0.5" />
                  <span>Saved in our Admin Panel with a unique Enquiry ID + ready WhatsApp brief</span>
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => openBulkModal()}
              className="mt-7 w-full min-h-[48px] bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-700/20"
            >
              Request Bulk Order Quote
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>

      {/* Manufacturing Services */}
      <section className="bg-slate-50 border-y border-slate-200 py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700 mb-2">
              Capabilities
            </p>
            <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-slate-950">
              Manufacturing Services
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Core custom sportswear and apparel production categories manufactured to buyer specifications.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {MANUFACTURING_SERVICES.map((service) => (
              <div
                key={service.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
              >
                <div>
                  <h3 className="text-lg font-black uppercase tracking-tight text-slate-950">
                    {service.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {service.summary}
                  </p>
                  <ul className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs font-semibold text-slate-700">
                    {service.details.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {service.categoryFilter ? (
                  <button
                    type="button"
                    onClick={() => scrollToCatalog(service.categoryFilter)}
                    className="mt-5 text-xs font-black uppercase tracking-wider text-blue-700 hover:text-blue-900 inline-flex items-center gap-1.5 self-start min-h-[36px]"
                  >
                    View Designs <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openBulkModal({ productName: service.title })}
                    className="mt-5 text-xs font-black uppercase tracking-wider text-slate-900 hover:text-blue-700 inline-flex items-center gap-1.5 self-start min-h-[36px]"
                  >
                    Request Quotation <ArrowRight size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Studio Craftsmanship Strip */}
          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            {craftsmanshipCards.map((card) => (
              <figure key={card.title} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <img
                    src={card.image}
                    alt={card.title}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-5">
                  <h3 className="text-sm font-black uppercase tracking-wide text-slate-950">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    {card.caption}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Manufacturing Process Flow */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700 mb-2">
            How It Works
          </p>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-slate-950">
            From Sample Brief to International Dispatch
          </h2>
          <p className="mt-3 text-sm text-slate-600">
            Exact production timelines, fabric specifications, and shipping options are confirmed individually on each quotation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {MANUFACTURING_STEPS.map((item) => (
            <div key={item.step} className="border-t-2 border-slate-900 pt-4 pb-2 flex flex-col">
              <span className="font-mono text-xs font-black text-blue-700">{item.step}</span>
              <h3 className="mt-2 text-sm font-black uppercase tracking-tight text-slate-950">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Preserved & Upgraded Bulk Order Special Discounts */}
      <section className="bg-slate-950 text-white py-14 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-400 mb-2">
                Volume Pricing Guide
              </p>
              <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-white">
                Bulk Order Special Discounts
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                Indicative discount tiers for eligible teamwear and custom apparel manufacturing runs. Select any tier to pre-fill a bulk quotation enquiry.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <button
                type="button"
                onClick={() => openSampleModal()}
                className="min-h-[44px] px-5 border border-white/25 hover:bg-white/10 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Order a Sample First
              </button>
              <button
                type="button"
                onClick={() => openBulkModal()}
                className="min-h-[44px] px-5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
              >
                Request Bulk Quote
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {BULK_DISCOUNT_TIERS.map((offer) => (
              <div
                key={offer.range}
                className="bg-white/5 border border-white/15 rounded-2xl p-5 flex flex-col justify-between hover:border-blue-400 transition-colors"
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Order Quantity
                  </p>
                  <p className="text-lg font-black text-white mt-1">
                    {offer.range} Pieces
                  </p>
                  <p className="text-2xl font-black text-amber-400 mt-3">
                    {offer.discount} OFF
                  </p>
                  <p className="text-xs text-slate-300 mt-1.5">
                    {offer.note}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openBulkModal({ quantity: offer.minQty })}
                  className="mt-5 w-full min-h-[40px] bg-white/10 hover:bg-blue-600 text-white rounded-xl text-[11px] font-bold uppercase tracking-wider transition-colors"
                >
                  Quote {offer.minQty}+ Pcs
                </button>
              </div>
            ))}

            {/* Larger Orders Card */}
            <div className="bg-blue-700 border border-blue-500 rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-100">
                  Custom Contract
                </p>
                <p className="text-lg font-black text-white mt-1">
                  Larger Orders (10,000+)
                </p>
                <p className="text-xs text-blue-100 mt-3 leading-relaxed">
                  Share your full specification brief for tailored factory quotation, fabric planning, and export scheduling.
                </p>
              </div>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => openBulkModal({ quantity: 10000 })}
                  className="w-full min-h-[40px] bg-white text-slate-950 hover:bg-slate-100 rounded-xl text-[11px] font-black uppercase tracking-wider transition-colors"
                >
                  Request Custom Quote
                </button>
                <button
                  type="button"
                  onClick={() => handleWhatsAppOrder('Bulk Order Inquiry (10,000+ Pieces)')}
                  className="w-full min-h-[40px] bg-blue-800 hover:bg-blue-900 text-white rounded-xl text-[11px] font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle size={14} /> WhatsApp Direct
                </button>
              </div>
            </div>
          </div>

          <p className="mt-6 text-xs text-slate-400 leading-relaxed flex items-start gap-2">
            <Info size={14} className="shrink-0 mt-0.5 text-amber-400" />
            <span>
              Discount conditions: Applies to eligible custom sportswear and apparel manufacturing orders subject to style, fabric, printing/embroidery complexity, and confirmation by our team on your formal quotation. Note that the 50–100 and 100–200 piece brackets currently list the same 10% rate pending admin review. Individual samples are quoted separately.
            </span>
          </p>
        </div>
      </section>

      {/* Catalog Anchor & Compact Sticky Filter/Search Bar */}
      <div
        ref={catalogRef}
        className="sticky top-[72px] md:top-[80px] z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          {/* Category Dropdown */}
          <div className="relative w-full sm:w-64">
            <button
              type="button"
              onClick={() => setIsCategoryOpen(!isCategoryOpen)}
              className="w-full min-h-[44px] flex items-center justify-between px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-black uppercase tracking-wider text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <span className="truncate">
                {activeCategory === 'all'
                  ? 'All Manufacturing Lines'
                  : categories.find(c => c.id === activeCategory)?.title}
              </span>
              <ChevronDown
                size={16}
                className={`shrink-0 ml-2 transition-transform duration-200 ${isCategoryOpen ? 'rotate-180' : ''}`}
              />
            </button>
            <AnimatePresence>
              {isCategoryOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden max-h-80 overflow-y-auto z-50"
                >
                  <button
                    type="button"
                    onClick={() => { setActiveCategory('all'); setIsCategoryOpen(false); }}
                    className={`w-full text-left px-4 py-3 text-xs font-black uppercase tracking-wider hover:bg-blue-50 transition-colors ${activeCategory === 'all' ? 'bg-blue-50 text-blue-700' : 'text-slate-700'}`}
                  >
                    All Manufacturing Lines
                  </button>
                  {categories.map(cat => (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => { setActiveCategory(cat.id); setIsCategoryOpen(false); }}
                      className={`w-full text-left px-4 py-3 text-xs font-black uppercase tracking-wider hover:bg-blue-50 transition-colors ${activeCategory === cat.id ? 'bg-blue-50 text-blue-700' : 'text-slate-700'}`}
                    >
                      {cat.title}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Search Designs */}
          <div className="relative flex-1 sm:max-w-lg">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search designs (e.g. 'Basketball', 'Hoodies #3')..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-10 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white text-sm font-medium transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Design Catalog Gallery (All 10 Existing Collections & Cloudinary Assets Preserved) */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {filteredCategories.length > 0 ? (
          filteredCategories.map((category) => (
            <section key={category.id} className="mb-20">
              {/* Clean Editorial Category Header */}
              <div className="pb-6 mb-8 border-b border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                <div className="max-w-3xl">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700 mb-1.5">
                    Design Collection • Reference From ${category.price}
                  </p>
                  <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-slate-950">
                    {category.title}
                  </h2>
                  <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                    {category.description}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Maximize2 size={14} className="text-slate-400" /> {category.sizeInfo}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Info size={14} className="text-slate-400" /> {category.colorNote}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openSampleModal({
                        category: category.title,
                        productName: category.title,
                        productReference: category.id
                      })
                    }
                    className="min-h-[42px] px-4 border border-slate-300 hover:border-slate-900 text-slate-900 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    Sample
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openBulkModal({
                        category: category.title,
                        productName: category.title,
                        productReference: category.id
                      })
                    }
                    className="min-h-[42px] px-4 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    Bulk Quote
                  </button>
                </div>
              </div>

              {/* Product Design Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {category.images.map((img, index) => {
                  const designLabel = `${category.title} Design #${index + 1}`;
                  const designRef = `${category.id}-design-${index + 1}`;
                  return (
                    <motion.div
                      key={`${category.id}-${index}`}
                      initial={{ opacity: 0, y: 12 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.1 }}
                      className="group bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-slate-400 hover:shadow-lg transition-all duration-200 flex flex-col"
                    >
                      {/* Image Container */}
                      <div
                        className="relative aspect-[4/5] overflow-hidden bg-slate-50 cursor-zoom-in"
                        onClick={() => setSelectedImage(img)}
                      >
                        <img
                          src={img}
                          alt={`${category.title} Design ${index + 1}`}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity">
                          <div className="bg-white/95 p-2 rounded-full shadow-md">
                            <ZoomIn size={18} className="text-slate-900" />
                          </div>
                        </div>
                      </div>

                      {/* Details */}
                      <div className="p-4 flex-grow flex flex-col">
                        <div className="flex justify-between items-start gap-2 mb-1">
                          <h3 className="font-black uppercase tracking-tight text-sm leading-snug text-slate-950">
                            {designLabel}
                          </h3>
                          <span className="text-blue-700 font-black text-base tracking-tight shrink-0">
                            ${category.price}
                          </span>
                        </div>
                        <p className="text-slate-500 text-[11px] font-semibold mb-4">
                          Custom {category.title} • Ref: {designRef}
                        </p>

                        <div className="mt-auto space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                openSampleModal({
                                  category: category.title,
                                  productName: designLabel,
                                  productReference: designRef
                                })
                              }
                              className="min-h-[40px] border border-slate-300 hover:border-slate-900 hover:bg-slate-50 text-slate-900 rounded-lg font-bold uppercase tracking-wider text-[10px] transition-colors"
                            >
                              Order Sample
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openBulkModal({
                                  category: category.title,
                                  productName: designLabel,
                                  productReference: designRef
                                })
                              }
                              className="min-h-[40px] bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white rounded-lg font-bold uppercase tracking-wider text-[10px] transition-colors"
                            >
                              Bulk Quote
                            </button>
                          </div>

                          {/* Preserved Existing WhatsApp Button */}
                          <button
                            type="button"
                            onClick={() => handleWhatsAppOrder(designLabel)}
                            className="w-full min-h-[44px] bg-slate-950 text-white rounded-lg font-black uppercase tracking-wider text-[11px] flex items-center justify-center gap-2 hover:bg-emerald-700 transition-colors"
                          >
                            <MessageCircle size={16} />
                            Order via WhatsApp
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </section>
          ))
        ) : (
          <div className="py-24 text-center">
            <div className="inline-flex p-5 bg-slate-100 rounded-full mb-5">
              <Search size={36} className="text-slate-400" />
            </div>
            <h3 className="text-xl font-black uppercase text-slate-950 mb-2">No matching designs found</h3>
            <p className="text-slate-500 text-sm mb-6">
              Try adjusting your search terms or selecting another collection.
            </p>
            <button
              type="button"
              onClick={() => { setSearchQuery(''); setActiveCategory('all'); }}
              className="min-h-[44px] px-7 bg-slate-950 text-white font-black uppercase tracking-wider text-xs rounded-xl hover:bg-blue-700 transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        )}
      </main>

      {/* Image Preview Modal */}
      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4 md:p-8"
            onClick={() => setSelectedImage(null)}
          >
            <button
              type="button"
              aria-label="Close image preview"
              className="absolute top-6 right-6 text-white hover:text-blue-400 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
              onClick={() => setSelectedImage(null)}
            >
              <X size={34} />
            </button>
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.94 }}
              className="relative max-w-5xl w-full h-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={selectedImage}
                alt="Manufacturing Design Preview"
                className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                referrerPolicy="no-referrer"
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Closing B2B Call to Action */}
      <section className="bg-slate-950 text-white py-16 sm:py-20 border-t border-white/10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400 mb-3">
            Sialkot, Pakistan • International Export Desk
          </p>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-4">
            Ready to Start Your Sample or Bulk Production Brief?
          </h2>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl mx-auto mb-8 leading-relaxed">
            Every enquiry is saved directly for our manufacturing team with a unique reference ID and formatted WhatsApp handoff. Final pricing, fabric details, and lead times are confirmed on your quotation.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3.5">
            <button
              type="button"
              onClick={() => openSampleModal()}
              className="min-h-[50px] px-8 bg-white hover:bg-slate-100 text-slate-950 rounded-xl font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <FileText size={16} /> Order a Sample
            </button>
            <button
              type="button"
              onClick={() => openBulkModal()}
              className="min-h-[50px] px-8 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Package size={16} /> Request Bulk Order Quote
            </button>
            <button
              type="button"
              onClick={() => handleWhatsAppOrder('Bulk Order Inquiry')}
              className="min-h-[50px] px-8 border border-white/25 hover:bg-emerald-700 hover:border-emerald-600 text-white rounded-xl font-black uppercase tracking-wider text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle size={16} /> WhatsApp Us
            </button>
          </div>
        </div>
      </section>

      {/* Dedicated Sample Order & Bulk Quote Modals */}
      <SampleOrderModal
        isOpen={isSampleModalOpen}
        onClose={() => setIsSampleModalOpen(false)}
        prefill={modalPrefill}
      />
      <BulkQuoteModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        prefill={modalPrefill}
      />
    </div>
  );
};

export default SportStore;
