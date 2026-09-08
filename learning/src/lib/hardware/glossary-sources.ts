import type { GlossarySource } from "@learning/lib/content/glossary";

/**
 * 하드웨어 용어집이 인용할 수 있는 출처 목록.
 * 용어마다 임의 URL을 적지 않고 이 표에서만 고르게 해 링크가 썩는 것을 막는다.
 */
export const hardwareSources = {
  computerArchitecture: {
    title: "Wikipedia · Computer architecture",
    url: "https://en.wikipedia.org/wiki/Computer_architecture",
  },
  vonNeumann: {
    title: "Wikipedia · Von Neumann architecture",
    url: "https://en.wikipedia.org/wiki/Von_Neumann_architecture",
  },
  instructionSet: {
    title: "Wikipedia · Instruction set architecture",
    url: "https://en.wikipedia.org/wiki/Instruction_set_architecture",
  },
  amdahlLaw: {
    title: "Wikipedia · Amdahl's law",
    url: "https://en.wikipedia.org/wiki/Amdahl%27s_law",
  },
  firmware: {
    title: "Wikipedia · Firmware",
    url: "https://en.wikipedia.org/wiki/Firmware",
  },
  cpuCache: {
    title: "Wikipedia · CPU cache",
    url: "https://en.wikipedia.org/wiki/CPU_cache",
  },
  instructionPipelining: {
    title: "Wikipedia · Instruction pipelining",
    url: "https://en.wikipedia.org/wiki/Instruction_pipelining",
  },
  branchPredictor: {
    title: "Wikipedia · Branch predictor",
    url: "https://en.wikipedia.org/wiki/Branch_predictor",
  },
  simultaneousMultithreading: {
    title: "Wikipedia · Simultaneous multithreading",
    url: "https://en.wikipedia.org/wiki/Simultaneous_multithreading",
  },
  simd: {
    title: "Wikipedia · Single instruction, multiple data",
    url: "https://en.wikipedia.org/wiki/Single_instruction,_multiple_data",
  },
  translationLookasideBuffer: {
    title: "Wikipedia · Translation lookaside buffer",
    url: "https://en.wikipedia.org/wiki/Translation_lookaside_buffer",
  },
  thermalDesignPower: {
    title: "Wikipedia · Thermal design power",
    url: "https://en.wikipedia.org/wiki/Thermal_design_power",
  },
  x86: { title: "Wikipedia · x86", url: "https://en.wikipedia.org/wiki/X86" },
  armArchitecture: {
    title: "Wikipedia · ARM architecture family",
    url: "https://en.wikipedia.org/wiki/ARM_architecture_family",
  },
  chiplet: {
    title: "Wikipedia · Chiplet",
    url: "https://en.wikipedia.org/wiki/Chiplet",
  },
  semiconductorFabrication: {
    title: "Wikipedia · Semiconductor device fabrication",
    url: "https://en.wikipedia.org/wiki/Semiconductor_device_fabrication",
  },
  cpuSocket: {
    title: "Wikipedia · CPU socket",
    url: "https://en.wikipedia.org/wiki/CPU_socket",
  },
  dram: {
    title: "Wikipedia · Dynamic random-access memory",
    url: "https://en.wikipedia.org/wiki/Dynamic_random-access_memory",
  },
  ddr5: {
    title: "Wikipedia · DDR5 SDRAM",
    url: "https://en.wikipedia.org/wiki/DDR5_SDRAM",
  },
  memoryTimings: {
    title: "Wikipedia · Memory timings",
    url: "https://en.wikipedia.org/wiki/Memory_timings",
  },
  eccMemory: {
    title: "Wikipedia · ECC memory",
    url: "https://en.wikipedia.org/wiki/ECC_memory",
  },
  virtualMemory: {
    title: "Wikipedia · Virtual memory",
    url: "https://en.wikipedia.org/wiki/Virtual_memory",
  },
  localityOfReference: {
    title: "Wikipedia · Locality of reference",
    url: "https://en.wikipedia.org/wiki/Locality_of_reference",
  },
  hardDiskDrive: {
    title: "Wikipedia · Hard disk drive",
    url: "https://en.wikipedia.org/wiki/Hard_disk_drive",
  },
  flashMemory: {
    title: "Wikipedia · Flash memory",
    url: "https://en.wikipedia.org/wiki/Flash_memory",
  },
  solidStateDrive: {
    title: "Wikipedia · Solid-state drive",
    url: "https://en.wikipedia.org/wiki/Solid-state_drive",
  },
  nvme: {
    title: "Wikipedia · NVM Express",
    url: "https://en.wikipedia.org/wiki/NVM_Express",
  },
  trim: {
    title: "Wikipedia · Trim (computing)",
    url: "https://en.wikipedia.org/wiki/Trim_(computing)",
  },
  writeAmplification: {
    title: "Wikipedia · Write amplification",
    url: "https://en.wikipedia.org/wiki/Write_amplification",
  },
  smart: {
    title: "Wikipedia · S.M.A.R.T.",
    url: "https://en.wikipedia.org/wiki/S.M.A.R.T.",
  },
  raid: {
    title: "Wikipedia · RAID",
    url: "https://en.wikipedia.org/wiki/RAID",
  },
  fileSystem: {
    title: "Wikipedia · File system",
    url: "https://en.wikipedia.org/wiki/File_system",
  },
  backup: {
    title: "Wikipedia · Backup",
    url: "https://en.wikipedia.org/wiki/Backup",
  },
  iops: {
    title: "Wikipedia · IOPS",
    url: "https://en.wikipedia.org/wiki/IOPS",
  },
  computerFormFactor: {
    title: "Wikipedia · Computer form factor",
    url: "https://en.wikipedia.org/wiki/Computer_form_factor",
  },
  chipset: {
    title: "Wikipedia · Chipset",
    url: "https://en.wikipedia.org/wiki/Chipset",
  },
  pciExpress: {
    title: "Wikipedia · PCI Express",
    url: "https://en.wikipedia.org/wiki/PCI_Express",
  },
  m2: { title: "Wikipedia · M.2", url: "https://en.wikipedia.org/wiki/M.2" },
  uefi: {
    title: "Wikipedia · UEFI",
    url: "https://en.wikipedia.org/wiki/UEFI",
  },
  powerOnSelfTest: {
    title: "Wikipedia · Power-on self-test",
    url: "https://en.wikipedia.org/wiki/Power-on_self-test",
  },
  voltageRegulatorModule: {
    title: "Wikipedia · Voltage regulator module",
    url: "https://en.wikipedia.org/wiki/Voltage_regulator_module",
  },
  gpu: {
    title: "Wikipedia · Graphics processing unit",
    url: "https://en.wikipedia.org/wiki/Graphics_processing_unit",
  },
  rasterisation: {
    title: "Wikipedia · Rasterisation",
    url: "https://en.wikipedia.org/wiki/Rasterisation",
  },
  shader: {
    title: "Wikipedia · Shader",
    url: "https://en.wikipedia.org/wiki/Shader",
  },
  rayTracing: {
    title: "Wikipedia · Ray tracing (graphics)",
    url: "https://en.wikipedia.org/wiki/Ray_tracing_(graphics)",
  },
  vulkan: {
    title: "Wikipedia · Vulkan",
    url: "https://en.wikipedia.org/wiki/Vulkan",
  },
  imageScaling: {
    title: "Wikipedia · Image scaling",
    url: "https://en.wikipedia.org/wiki/Image_scaling",
  },
  atx: { title: "Wikipedia · ATX", url: "https://en.wikipedia.org/wiki/ATX" },
  powerSupplyUnit: {
    title: "Wikipedia · Power supply unit (computer)",
    url: "https://en.wikipedia.org/wiki/Power_supply_unit_(computer)",
  },
  eightyPlus: {
    title: "Wikipedia · 80 Plus",
    url: "https://en.wikipedia.org/wiki/80_Plus",
  },
  powerFactor: {
    title: "Wikipedia · Power factor",
    url: "https://en.wikipedia.org/wiki/Power_factor",
  },
  ups: {
    title: "Wikipedia · Uninterruptible power supply",
    url: "https://en.wikipedia.org/wiki/Uninterruptible_power_supply",
  },
  heatSink: {
    title: "Wikipedia · Heat sink",
    url: "https://en.wikipedia.org/wiki/Heat_sink",
  },
  heatPipe: {
    title: "Wikipedia · Heat pipe",
    url: "https://en.wikipedia.org/wiki/Heat_pipe",
  },
  thermalInterfaceMaterial: {
    title: "Wikipedia · Thermal interface material",
    url: "https://en.wikipedia.org/wiki/Thermal_interface_material",
  },
  dynamicFrequencyScaling: {
    title: "Wikipedia · Dynamic frequency scaling",
    url: "https://en.wikipedia.org/wiki/Dynamic_frequency_scaling",
  },
  computerFan: {
    title: "Wikipedia · Computer fan",
    url: "https://en.wikipedia.org/wiki/Computer_fan",
  },
  decibel: {
    title: "Wikipedia · Decibel",
    url: "https://en.wikipedia.org/wiki/Decibel",
  },
  lcd: {
    title: "Wikipedia · Liquid-crystal display",
    url: "https://en.wikipedia.org/wiki/Liquid-crystal_display",
  },
  oled: {
    title: "Wikipedia · OLED",
    url: "https://en.wikipedia.org/wiki/OLED",
  },
  ipsPanel: {
    title: "Wikipedia · IPS panel",
    url: "https://en.wikipedia.org/wiki/IPS_panel",
  },
  backlight: {
    title: "Wikipedia · Backlight",
    url: "https://en.wikipedia.org/wiki/Backlight",
  },
  contrastRatio: {
    title: "Wikipedia · Contrast ratio",
    url: "https://en.wikipedia.org/wiki/Contrast_ratio",
  },
  gammaCorrection: {
    title: "Wikipedia · Gamma correction",
    url: "https://en.wikipedia.org/wiki/Gamma_correction",
  },
  gamut: {
    title: "Wikipedia · Gamut",
    url: "https://en.wikipedia.org/wiki/Gamut",
  },
  srgb: {
    title: "Wikipedia · sRGB",
    url: "https://en.wikipedia.org/wiki/SRGB",
  },
  colorDepth: {
    title: "Wikipedia · Color depth",
    url: "https://en.wikipedia.org/wiki/Color_depth",
  },
  iccProfile: {
    title: "Wikipedia · ICC profile",
    url: "https://en.wikipedia.org/wiki/ICC_profile",
  },
  colorDifference: {
    title: "Wikipedia · Color difference",
    url: "https://en.wikipedia.org/wiki/Color_difference",
  },
  hdrVideo: {
    title: "Wikipedia · High-dynamic-range video",
    url: "https://en.wikipedia.org/wiki/High-dynamic-range_video",
  },
  candelaPerSquareMetre: {
    title: "Wikipedia · Candela per square metre",
    url: "https://en.wikipedia.org/wiki/Candela_per_square_metre",
  },
  screenBurnIn: {
    title: "Wikipedia · Screen burn-in",
    url: "https://en.wikipedia.org/wiki/Screen_burn-in",
  },
  pixelDensity: {
    title: "Wikipedia · Pixel density",
    url: "https://en.wikipedia.org/wiki/Pixel_density",
  },
  displayAspectRatio: {
    title: "Wikipedia · Display aspect ratio",
    url: "https://en.wikipedia.org/wiki/Display_aspect_ratio",
  },
  refreshRate: {
    title: "Wikipedia · Refresh rate",
    url: "https://en.wikipedia.org/wiki/Refresh_rate",
  },
  variableRefreshRate: {
    title: "Wikipedia · Variable refresh rate",
    url: "https://en.wikipedia.org/wiki/Variable_refresh_rate",
  },
  responseTime: {
    title: "Wikipedia · Response time (technology)",
    url: "https://en.wikipedia.org/wiki/Response_time_(technology)",
  },
  screenTearing: {
    title: "Wikipedia · Screen tearing",
    url: "https://en.wikipedia.org/wiki/Screen_tearing",
  },
  hdmi: {
    title: "Wikipedia · HDMI",
    url: "https://en.wikipedia.org/wiki/HDMI",
  },
  displayPort: {
    title: "Wikipedia · DisplayPort",
    url: "https://en.wikipedia.org/wiki/DisplayPort",
  },
  displayStreamCompression: {
    title: "Wikipedia · Display Stream Compression",
    url: "https://en.wikipedia.org/wiki/Display_Stream_Compression",
  },
  chromaSubsampling: {
    title: "Wikipedia · Chroma subsampling",
    url: "https://en.wikipedia.org/wiki/Chroma_subsampling",
  },
  edid: {
    title: "Wikipedia · Extended Display Identification Data",
    url: "https://en.wikipedia.org/wiki/Extended_Display_Identification_Data",
  },
  vesaMount: {
    title: "Wikipedia · Flat Display Mounting Interface",
    url: "https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface",
  },
  pulseWidthModulation: {
    title: "Wikipedia · Pulse-width modulation",
    url: "https://en.wikipedia.org/wiki/Pulse-width_modulation",
  },
  sound: {
    title: "Wikipedia · Sound",
    url: "https://en.wikipedia.org/wiki/Sound",
  },
  frequencyResponse: {
    title: "Wikipedia · Frequency response",
    url: "https://en.wikipedia.org/wiki/Frequency_response",
  },
  sampling: {
    title: "Wikipedia · Sampling (signal processing)",
    url: "https://en.wikipedia.org/wiki/Sampling_(signal_processing)",
  },
  nyquistShannon: {
    title: "Wikipedia · Nyquist–Shannon sampling theorem",
    url: "https://en.wikipedia.org/wiki/Nyquist%E2%80%93Shannon_sampling_theorem",
  },
  pulseCodeModulation: {
    title: "Wikipedia · Pulse-code modulation",
    url: "https://en.wikipedia.org/wiki/Pulse-code_modulation",
  },
  dac: {
    title: "Wikipedia · Digital-to-analog converter",
    url: "https://en.wikipedia.org/wiki/Digital-to-analog_converter",
  },
  electricalImpedance: {
    title: "Wikipedia · Electrical impedance",
    url: "https://en.wikipedia.org/wiki/Electrical_impedance",
  },
  totalHarmonicDistortion: {
    title: "Wikipedia · Total harmonic distortion",
    url: "https://en.wikipedia.org/wiki/Total_harmonic_distortion",
  },
  signalToNoiseRatio: {
    title: "Wikipedia · Signal-to-noise ratio",
    url: "https://en.wikipedia.org/wiki/Signal-to-noise_ratio",
  },
  audioLatency: {
    title: "Wikipedia · Latency (audio)",
    url: "https://en.wikipedia.org/wiki/Latency_(audio)",
  },
  bluetooth: {
    title: "Wikipedia · Bluetooth",
    url: "https://en.wikipedia.org/wiki/Bluetooth",
  },
  spatialAudio: {
    title: "Wikipedia · 3D audio effect",
    url: "https://en.wikipedia.org/wiki/3D_audio_effect",
  },
  soundCard: {
    title: "Wikipedia · Sound card",
    url: "https://en.wikipedia.org/wiki/Sound_card",
  },
  loudspeaker: {
    title: "Wikipedia · Loudspeaker",
    url: "https://en.wikipedia.org/wiki/Loudspeaker",
  },
  headphones: {
    title: "Wikipedia · Headphones",
    url: "https://en.wikipedia.org/wiki/Headphones",
  },
  audioCrossover: {
    title: "Wikipedia · Audio crossover",
    url: "https://en.wikipedia.org/wiki/Audio_crossover",
  },
  architecturalAcoustics: {
    title: "Wikipedia · Architectural acoustics",
    url: "https://en.wikipedia.org/wiki/Architectural_acoustics",
  },
  reverberation: {
    title: "Wikipedia · Reverberation",
    url: "https://en.wikipedia.org/wiki/Reverberation",
  },
  roomModes: {
    title: "Wikipedia · Room modes",
    url: "https://en.wikipedia.org/wiki/Room_modes",
  },
  microphone: {
    title: "Wikipedia · Microphone",
    url: "https://en.wikipedia.org/wiki/Microphone",
  },
  phantomPower: {
    title: "Wikipedia · Phantom power",
    url: "https://en.wikipedia.org/wiki/Phantom_power",
  },
  keyboardTechnology: {
    title: "Wikipedia · Keyboard technology",
    url: "https://en.wikipedia.org/wiki/Keyboard_technology",
  },
  keyRollover: {
    title: "Wikipedia · Key rollover",
    url: "https://en.wikipedia.org/wiki/Key_rollover",
  },
  computerMouse: {
    title: "Wikipedia · Computer mouse",
    url: "https://en.wikipedia.org/wiki/Computer_mouse",
  },
  usb: { title: "Wikipedia · USB", url: "https://en.wikipedia.org/wiki/USB" },
  usbHardware: {
    title: "Wikipedia · USB hardware",
    url: "https://en.wikipedia.org/wiki/USB_hardware",
  },
  thunderbolt: {
    title: "Wikipedia · Thunderbolt (interface)",
    url: "https://en.wikipedia.org/wiki/Thunderbolt_(interface)",
  },
  usb4: {
    title: "Wikipedia · USB4",
    url: "https://en.wikipedia.org/wiki/USB4",
  },
  ethernet: {
    title: "Wikipedia · Ethernet",
    url: "https://en.wikipedia.org/wiki/Ethernet",
  },
  wifi: {
    title: "Wikipedia · Wi-Fi",
    url: "https://en.wikipedia.org/wiki/Wi-Fi",
  },
  humanInterfaceDevice: {
    title: "Wikipedia · Human interface device",
    url: "https://en.wikipedia.org/wiki/Human_interface_device",
  },
  videoCapture: {
    title: "Wikipedia · Video capture",
    url: "https://en.wikipedia.org/wiki/Video_capture",
  },
  electrostaticDischarge: {
    title: "Wikipedia · Electrostatic discharge",
    url: "https://en.wikipedia.org/wiki/Electrostatic_discharge",
  },
  memtest: {
    title: "Memtest86+ · Official site",
    url: "https://www.memtest.org/",
  },
  benchmark: {
    title: "Wikipedia · Benchmark (computing)",
    url: "https://en.wikipedia.org/wiki/Benchmark_(computing)",
  },
  bathtubCurve: {
    title: "Wikipedia · Bathtub curve",
    url: "https://en.wikipedia.org/wiki/Bathtub_curve",
  },
} as const satisfies Record<string, GlossarySource>;

export type HardwareSourceKey = keyof typeof hardwareSources;
