export type AddressLocation = { provinces: Record<string, Record<string, string[]>> };

export const addressLocations: Record<string, AddressLocation> = {
  "Sri Lanka": { provinces: {
    "Western Province": { Colombo: ["Colombo", "Dehiwala", "Moratuwa", "Sri Jayawardenepura Kotte"], Gampaha: ["Gampaha", "Negombo", "Wattala", "Ja-Ela"], Kalutara: ["Kalutara", "Panadura", "Horana", "Beruwala"] },
    "Central Province": { Kandy: ["Kandy", "Peradeniya", "Gampola"], Matale: ["Matale", "Dambulla"], "Nuwara Eliya": ["Nuwara Eliya", "Hatton"] },
    "Southern Province": { Galle: ["Galle", "Hikkaduwa", "Ambalangoda", "Elpitiya"], Matara: ["Matara", "Weligama", "Akuressa"], Hambantota: ["Hambantota", "Tangalle", "Tissamaharama"] },
    "Northern Province": { Jaffna: ["Jaffna", "Nallur", "Point Pedro"], Kilinochchi: ["Kilinochchi"], Mannar: ["Mannar"], Mullaitivu: ["Mullaitivu"], Vavuniya: ["Vavuniya"] },
    "Eastern Province": { Ampara: ["Ampara", "Kalmunai", "Akkaraipattu"], Batticaloa: ["Batticaloa", "Eravur"], Trincomalee: ["Trincomalee", "Kinniya"] },
    "North Western Province": { Kurunegala: ["Kurunegala", "Kuliyapitiya", "Puttalam"], Puttalam: ["Puttalam", "Chilaw"] },
    "North Central Province": { Anuradhapura: ["Anuradhapura", "Kekirawa"], Polonnaruwa: ["Polonnaruwa", "Hingurakgoda"] },
    "Uva Province": { Badulla: ["Badulla", "Bandarawela", "Haputale"], Monaragala: ["Monaragala", "Wellawaya"] },
    "Sabaragamuwa Province": { Kegalle: ["Kegalle", "Mawanella"], Ratnapura: ["Ratnapura", "Embilipitiya", "Balangoda"] },
  } },
  "United States": { provinces: { California: { "Los Angeles County": ["Los Angeles", "Long Beach"], "San Diego County": ["San Diego"] }, "New York": { "New York County": ["New York"], "Kings County": ["Brooklyn"] }, Texas: { "Harris County": ["Houston"], "Dallas County": ["Dallas"] }, Florida: { "Miami-Dade County": ["Miami"], "Orange County": ["Orlando"] } } },
  Canada: { provinces: { Ontario: { Toronto: ["Toronto"], Ottawa: ["Ottawa"] }, Quebec: { Montreal: ["Montreal"], Quebec: ["Quebec City"] }, Alberta: { Calgary: ["Calgary"], Edmonton: ["Edmonton"] }, "British Columbia": { Vancouver: ["Vancouver"], Victoria: ["Victoria"] } } },
  Australia: { provinces: { "New South Wales": { Sydney: ["Sydney"], Newcastle: ["Newcastle"] }, Victoria: { Melbourne: ["Melbourne"] }, Queensland: { Brisbane: ["Brisbane"], Cairns: ["Cairns"] }, "Western Australia": { Perth: ["Perth"] } } },
  "United Kingdom": { provinces: { England: { London: ["London"], Manchester: ["Manchester"], Birmingham: ["Birmingham"] }, Scotland: { Glasgow: ["Glasgow"], Edinburgh: ["Edinburgh"] }, Wales: { Cardiff: ["Cardiff"] }, "Northern Ireland": { Belfast: ["Belfast"] } } },
};

export const addressCountries = Object.keys(addressLocations);
