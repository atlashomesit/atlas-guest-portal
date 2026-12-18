/**
 * GUEST-179 (CHK-GUEST-074): Offline/cached 6-digit Indian PIN code -> city & canonical Indian state lookup.
 * Uses India Post 2-digit postal circle ranges + 3-digit sorting-district city prefixes so guests on
 * mobile get instant, zero-network auto-fill without blocking manual city/state override.
 */

export interface IndianPinLookupResult {
  pinCode: string;
  city: string;
  state: string;
}

export const CANONICAL_INDIAN_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

/** 3-digit PIN prefix -> { city, state } for major Indian metros, district HQs, and stay destinations. */
const PIN3_PREFIX_MAP: Record<string, { city: string; state: string }> = {
  // Delhi NCR
  '110': { city: 'New Delhi', state: 'Delhi' },
  '121': { city: 'Faridabad', state: 'Haryana' },
  '122': { city: 'Gurugram', state: 'Haryana' },
  '124': { city: 'Rohtak', state: 'Haryana' },
  '132': { city: 'Karnal', state: 'Haryana' },
  '134': { city: 'Panchkula', state: 'Haryana' },
  '201': { city: 'Noida', state: 'Uttar Pradesh' },
  // Punjab & Chandigarh
  '140': { city: 'Mohali', state: 'Punjab' },
  '141': { city: 'Ludhiana', state: 'Punjab' },
  '143': { city: 'Amritsar', state: 'Punjab' },
  '144': { city: 'Jalandhar', state: 'Punjab' },
  '147': { city: 'Patiala', state: 'Punjab' },
  '160': { city: 'Chandigarh', state: 'Chandigarh' },
  // Himachal Pradesh
  '171': { city: 'Shimla', state: 'Himachal Pradesh' },
  '173': { city: 'Solan', state: 'Himachal Pradesh' },
  '174': { city: 'Baddi', state: 'Himachal Pradesh' },
  '175': { city: 'Manali', state: 'Himachal Pradesh' },
  '176': { city: 'Dharamshala', state: 'Himachal Pradesh' },
  // Jammu & Kashmir / Ladakh
  '180': { city: 'Jammu', state: 'Jammu and Kashmir' },
  '182': { city: 'Udhampur', state: 'Jammu and Kashmir' },
  '190': { city: 'Srinagar', state: 'Jammu and Kashmir' },
  '192': { city: 'Anantnag', state: 'Jammu and Kashmir' },
  '194': { city: 'Leh', state: 'Ladakh' },
  // Uttar Pradesh & Uttarakhand
  '208': { city: 'Kanpur', state: 'Uttar Pradesh' },
  '211': { city: 'Prayagraj', state: 'Uttar Pradesh' },
  '221': { city: 'Varanasi', state: 'Uttar Pradesh' },
  '226': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '248': { city: 'Dehradun', state: 'Uttarakhand' },
  '249': { city: 'Haridwar', state: 'Uttarakhand' },
  '250': { city: 'Meerut', state: 'Uttar Pradesh' },
  '262': { city: 'Haldwani', state: 'Uttarakhand' },
  '263': { city: 'Nainital', state: 'Uttarakhand' },
  '282': { city: 'Agra', state: 'Uttar Pradesh' },
  // Rajasthan
  '302': { city: 'Jaipur', state: 'Rajasthan' },
  '305': { city: 'Ajmer', state: 'Rajasthan' },
  '313': { city: 'Udaipur', state: 'Rajasthan' },
  '324': { city: 'Kota', state: 'Rajasthan' },
  '334': { city: 'Bikaner', state: 'Rajasthan' },
  '342': { city: 'Jodhpur', state: 'Rajasthan' },
  '345': { city: 'Jaisalmer', state: 'Rajasthan' },
  // Gujarat
  '360': { city: 'Rajkot', state: 'Gujarat' },
  '361': { city: 'Jamnagar', state: 'Gujarat' },
  '370': { city: 'Bhuj', state: 'Gujarat' },
  '380': { city: 'Ahmedabad', state: 'Gujarat' },
  '382': { city: 'Gandhinagar', state: 'Gujarat' },
  '390': { city: 'Vadodara', state: 'Gujarat' },
  '395': { city: 'Surat', state: 'Gujarat' },
  // Maharashtra & Goa
  '400': { city: 'Mumbai', state: 'Maharashtra' },
  '401': { city: 'Thane', state: 'Maharashtra' },
  '402': { city: 'Alibaug', state: 'Maharashtra' },
  '403': { city: 'Goa', state: 'Goa' },
  '410': { city: 'Navi Mumbai', state: 'Maharashtra' },
  '411': { city: 'Pune', state: 'Maharashtra' },
  '412': { city: 'Lonavala', state: 'Maharashtra' },
  '415': { city: 'Satara', state: 'Maharashtra' },
  '416': { city: 'Kolhapur', state: 'Maharashtra' },
  '422': { city: 'Nashik', state: 'Maharashtra' },
  '431': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  '440': { city: 'Nagpur', state: 'Maharashtra' },
  // Madhya Pradesh & Chhattisgarh
  '452': { city: 'Indore', state: 'Madhya Pradesh' },
  '456': { city: 'Ujjain', state: 'Madhya Pradesh' },
  '462': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '474': { city: 'Gwalior', state: 'Madhya Pradesh' },
  '482': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '492': { city: 'Raipur', state: 'Chhattisgarh' },
  '495': { city: 'Bilaspur', state: 'Chhattisgarh' },
  // Telangana & Andhra Pradesh
  '500': { city: 'Hyderabad', state: 'Telangana' },
  '501': { city: 'Hyderabad', state: 'Telangana' },
  '502': { city: 'Sangareddy', state: 'Telangana' },
  '506': { city: 'Warangal', state: 'Telangana' },
  '507': { city: 'Khammam', state: 'Telangana' },
  '515': { city: 'Anantapur', state: 'Andhra Pradesh' },
  '517': { city: 'Tirupati', state: 'Andhra Pradesh' },
  '520': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '522': { city: 'Guntur', state: 'Andhra Pradesh' },
  '530': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '533': { city: 'Rajahmundry', state: 'Andhra Pradesh' },
  // Karnataka
  '560': { city: 'Bengaluru', state: 'Karnataka' },
  '562': { city: 'Bengaluru Rural', state: 'Karnataka' },
  '570': { city: 'Mysuru', state: 'Karnataka' },
  '571': { city: 'Madikeri', state: 'Karnataka' },
  '575': { city: 'Mangaluru', state: 'Karnataka' },
  '576': { city: 'Udupi', state: 'Karnataka' },
  '577': { city: 'Chikkamagaluru', state: 'Karnataka' },
  '580': { city: 'Hubballi', state: 'Karnataka' },
  '583': { city: 'Ballari', state: 'Karnataka' },
  '590': { city: 'Belagavi', state: 'Karnataka' },
  // Tamil Nadu & Puducherry
  '600': { city: 'Chennai', state: 'Tamil Nadu' },
  '603': { city: 'Chengalpattu', state: 'Tamil Nadu' },
  '605': { city: 'Puducherry', state: 'Puducherry' },
  '620': { city: 'Tiruchirappalli', state: 'Tamil Nadu' },
  '624': { city: 'Kodaikanal', state: 'Tamil Nadu' },
  '625': { city: 'Madurai', state: 'Tamil Nadu' },
  '629': { city: 'Kanyakumari', state: 'Tamil Nadu' },
  '632': { city: 'Vellore', state: 'Tamil Nadu' },
  '636': { city: 'Salem', state: 'Tamil Nadu' },
  '641': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '643': { city: 'Ooty', state: 'Tamil Nadu' },
  // Kerala
  '673': { city: 'Kozhikode', state: 'Kerala' },
  '678': { city: 'Palakkad', state: 'Kerala' },
  '680': { city: 'Thrissur', state: 'Kerala' },
  '682': { city: 'Kochi', state: 'Kerala' },
  '685': { city: 'Munnar', state: 'Kerala' },
  '686': { city: 'Kottayam', state: 'Kerala' },
  '688': { city: 'Alappuzha', state: 'Kerala' },
  '691': { city: 'Kollam', state: 'Kerala' },
  '695': { city: 'Thiruvananthapuram', state: 'Kerala' },
  // West Bengal, Sikkim, Andaman & Nicobar
  '700': { city: 'Kolkata', state: 'West Bengal' },
  '711': { city: 'Howrah', state: 'West Bengal' },
  '713': { city: 'Durgapur', state: 'West Bengal' },
  '734': { city: 'Darjeeling', state: 'West Bengal' },
  '737': { city: 'Gangtok', state: 'Sikkim' },
  '744': { city: 'Port Blair', state: 'Andaman and Nicobar Islands' },
  // Odisha
  '751': { city: 'Bhubaneswar', state: 'Odisha' },
  '752': { city: 'Puri', state: 'Odisha' },
  '753': { city: 'Cuttack', state: 'Odisha' },
  '769': { city: 'Rourkela', state: 'Odisha' },
  // North East
  '781': { city: 'Guwahati', state: 'Assam' },
  '785': { city: 'Jorhat', state: 'Assam' },
  '786': { city: 'Dibrugarh', state: 'Assam' },
  '788': { city: 'Silchar', state: 'Assam' },
  '790': { city: 'Tawang', state: 'Arunachal Pradesh' },
  '791': { city: 'Itanagar', state: 'Arunachal Pradesh' },
  '793': { city: 'Shillong', state: 'Meghalaya' },
  '795': { city: 'Imphal', state: 'Manipur' },
  '796': { city: 'Aizawl', state: 'Mizoram' },
  '797': { city: 'Kohima', state: 'Nagaland' },
  '799': { city: 'Agartala', state: 'Tripura' },
  // Bihar & Jharkhand
  '800': { city: 'Patna', state: 'Bihar' },
  '823': { city: 'Gaya', state: 'Bihar' },
  '826': { city: 'Dhanbad', state: 'Jharkhand' },
  '831': { city: 'Jamshedpur', state: 'Jharkhand' },
  '834': { city: 'Ranchi', state: 'Jharkhand' },
  '842': { city: 'Muzaffarpur', state: 'Bihar' },
};

/** 2-digit PIN prefix -> fallback { city, state } when 3-digit district is not explicitly listed. */
const PIN2_STATE_MAP: Record<string, { city: string; state: string }> = {
  '11': { city: 'New Delhi', state: 'Delhi' },
  '12': { city: 'Gurugram', state: 'Haryana' },
  '13': { city: 'Ambala', state: 'Haryana' },
  '14': { city: 'Ludhiana', state: 'Punjab' },
  '15': { city: 'Bathinda', state: 'Punjab' },
  '16': { city: 'Chandigarh', state: 'Chandigarh' },
  '17': { city: 'Shimla', state: 'Himachal Pradesh' },
  '18': { city: 'Jammu', state: 'Jammu and Kashmir' },
  '19': { city: 'Srinagar', state: 'Jammu and Kashmir' },
  '20': { city: 'Noida', state: 'Uttar Pradesh' },
  '21': { city: 'Prayagraj', state: 'Uttar Pradesh' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '23': { city: 'Varanasi', state: 'Uttar Pradesh' },
  '24': { city: 'Bareilly', state: 'Uttar Pradesh' },
  '25': { city: 'Meerut', state: 'Uttar Pradesh' },
  '26': { city: 'Dehradun', state: 'Uttarakhand' },
  '27': { city: 'Gorakhpur', state: 'Uttar Pradesh' },
  '28': { city: 'Agra', state: 'Uttar Pradesh' },
  '30': { city: 'Jaipur', state: 'Rajasthan' },
  '31': { city: 'Udaipur', state: 'Rajasthan' },
  '32': { city: 'Kota', state: 'Rajasthan' },
  '33': { city: 'Sikar', state: 'Rajasthan' },
  '34': { city: 'Jodhpur', state: 'Rajasthan' },
  '36': { city: 'Rajkot', state: 'Gujarat' },
  '37': { city: 'Bhuj', state: 'Gujarat' },
  '38': { city: 'Ahmedabad', state: 'Gujarat' },
  '39': { city: 'Surat', state: 'Gujarat' },
  '40': { city: 'Mumbai', state: 'Maharashtra' },
  '41': { city: 'Pune', state: 'Maharashtra' },
  '42': { city: 'Nashik', state: 'Maharashtra' },
  '43': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  '44': { city: 'Nagpur', state: 'Maharashtra' },
  '45': { city: 'Indore', state: 'Madhya Pradesh' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '47': { city: 'Gwalior', state: 'Madhya Pradesh' },
  '48': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '49': { city: 'Raipur', state: 'Chhattisgarh' },
  '50': { city: 'Hyderabad', state: 'Telangana' },
  '51': { city: 'Tirupati', state: 'Andhra Pradesh' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '56': { city: 'Bengaluru', state: 'Karnataka' },
  '57': { city: 'Mysuru', state: 'Karnataka' },
  '58': { city: 'Hubballi', state: 'Karnataka' },
  '59': { city: 'Belagavi', state: 'Karnataka' },
  '60': { city: 'Chennai', state: 'Tamil Nadu' },
  '61': { city: 'Thanjavur', state: 'Tamil Nadu' },
  '62': { city: 'Madurai', state: 'Tamil Nadu' },
  '63': { city: 'Salem', state: 'Tamil Nadu' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '67': { city: 'Kozhikode', state: 'Kerala' },
  '68': { city: 'Kochi', state: 'Kerala' },
  '69': { city: 'Thiruvananthapuram', state: 'Kerala' },
  '70': { city: 'Kolkata', state: 'West Bengal' },
  '71': { city: 'Howrah', state: 'West Bengal' },
  '72': { city: 'Kharagpur', state: 'West Bengal' },
  '73': { city: 'Siliguri', state: 'West Bengal' },
  '74': { city: 'Barasat', state: 'West Bengal' },
  '75': { city: 'Bhubaneswar', state: 'Odisha' },
  '76': { city: 'Sambalpur', state: 'Odisha' },
  '77': { city: 'Rourkela', state: 'Odisha' },
  '78': { city: 'Guwahati', state: 'Assam' },
  '79': { city: 'Shillong', state: 'Meghalaya' },
  '80': { city: 'Patna', state: 'Bihar' },
  '81': { city: 'Bhagalpur', state: 'Bihar' },
  '82': { city: 'Gaya', state: 'Bihar' },
  '83': { city: 'Ranchi', state: 'Jharkhand' },
  '84': { city: 'Muzaffarpur', state: 'Bihar' },
  '85': { city: 'Purnia', state: 'Bihar' },
};

const lookupCache = new Map<string, IndianPinLookupResult | null>();

export function normalizeIndianPinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

/**
 * Resolves a 6-digit Indian PIN code (100000..859999) to city + canonical Indian state
 * using an offline cached India Post prefix table. Returns null for incomplete/invalid PINs.
 */
export function lookupIndianPinCode(rawPin: string): IndianPinLookupResult | null {
  const pinCode = normalizeIndianPinInput(rawPin);
  if (!/^[1-8]\d{5}$/.test(pinCode)) return null;

  if (lookupCache.has(pinCode)) {
    return lookupCache.get(pinCode) ?? null;
  }

  // Exact special Union Territory sub-ranges
  const pinNum = Number(pinCode);
  let resolved: { city: string; state: string } | null = null;
  if (pinNum >= 682551 && pinNum <= 682559) {
    resolved = { city: 'Kavaratti', state: 'Lakshadweep' };
  } else if (pinCode === '396210' || pinCode === '396220' || pinCode === '396230' || pinCode === '396240') {
    resolved = { city: 'Daman', state: 'Dadra and Nagar Haveli and Daman and Diu' };
  } else {
    const p3 = pinCode.slice(0, 3);
    const p2 = pinCode.slice(0, 2);
    resolved = PIN3_PREFIX_MAP[p3] ?? PIN2_STATE_MAP[p2] ?? null;
  }

  const result = resolved ? { pinCode, city: resolved.city, state: resolved.state } : null;
  lookupCache.set(pinCode, result);
  return result;
}
