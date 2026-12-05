/* ==========================================================================
   Continuum (PhoneVision Lab Web) · English Curriculum & Open-Source Roadmap
   --------------------------------------------------------------------------
   Strict 1:1 semantic parity with courses.js (c1..c8) and open-source.js
   (6 upstream stations). Zero-build Vanilla JS; no import/export.
   ========================================================================== */

window.PVL_COURSES_EN = {
  c1: {
    id: "c1",
    title: "What Are Computer Vision and Edge AI",
    subtitle: "In plain English: teaching a program to interpret images without relying on the cloud.",
    minutes: 12,
    level: "Beginner",
    goals: [
      "Explain in your own words what computer vision does",
      "Distinguish between cloud inference and edge inference",
      "Name the four roles in this pipeline and how data moves between them",
      "State clearly that this project performs image classification, not object detection",
      "List which capabilities in this project are not yet verified or connected"
    ],
    sections: [
      {
        heading: "Computer Vision: Interpreting Images Instead of Just Storing Them",
        paragraphs: [
          "The photos in your phone gallery are just raw data. Computer vision lets a program draw a conclusion from that data—for example, whether an image shows an apple or a pear—by computing rather than by human sight.",
          "Unlike conventional programming, you do not hard-code rules like 'if pixels are red, call it an apple.' Instead, you show the program many labeled images and let it extract patterns on its own. That pattern-finding process is called training, and the resulting set of learned numbers is called a model.",
          "At its core, a model is a large collection of weights. At runtime it converts an image into numbers, passes them through layers of computation, and assigns a score to each class—the highest score becomes its prediction.",
          "This project performs image classification only: one class label per image. It does not perform object detection—it will not count multiple objects or draw bounding boxes around them. Every screen in this platform reflects that boundary."
        ],
        bullets: [
          "Input: a single image",
          "Output: a confidence score per class and the top predicted class",
          "Classification answers 'what is this?'; detection answers 'how many and where?'—this project implements only the former"
        ],
        note: "Keeping classification and detection distinct matters. When screens here display a single class name and confidence score without boxes, that is by design—not a missing feature."
      },
      {
        heading: "Edge AI: Running the Model on the Device in Your Hand",
        paragraphs: [
          "Cloud recognition uploads images to a remote server, runs inference there, and sends the answer back. Its trade-offs are immediate: it needs internet connectivity, incurs round-trip latency, and sends your images off-device.",
          "Edge AI reverses that flow: the model runs locally on the device itself, images never leave your hardware, and predictions are computed on the spot. Your repurposed Android phone is the edge device here.",
          "'Edge' means computation happens right where data is captured rather than in a data center. Your phone acts as both camera and inference engine—that is the core meaning of Edge AI in this project.",
          "The choice is practical: an old phone already has a camera, CPU, and app runtime, and home Wi-Fi is enough to stream frames to your computer for dataset collection and training—no cloud account, paid service, or new hardware required."
        ],
        bullets: [
          "Edge inference takes live camera frames as input and outputs a class prediction per frame",
          "Inference runs on-device and works completely offline—networking is needed only when sending commands to a hardware controller",
          "Confidence reflects how certain the model is about its own guess; higher confidence is not the same thing as real-world accuracy"
        ]
      },
      {
        heading: "The Four Roles in This Pipeline",
        paragraphs: [
          "Breaking the workflow into four distinct roles keeps everything clear across the remaining lessons.",
          "Phone: the camera sensor. It streams live frames over LAN; once a model is imported, it also runs local inference and sends commands to the controller.",
          "Computer: the training host and recorder. It receives frames, runs classic OpenCV filters, manages datasets, trains models, exports model bundles, and records transport performance.",
          "Model Bundle: the portable artifact bridging the two. Exported on the computer and imported manually onto the phone.",
          "ESP32 Controller: the actuator side. It receives commands and drives hardware such as an LED. It only cares about commands, never images."
        ],
        bullets: [
          "Phone → Computer: live frames over LAN streaming",
          "Computer → Phone: model bundle via manual file copy (not automatic network push)",
          "Phone → Controller: control commands over LAN"
        ],
        note: "Remember that these three arrows use completely different transport mechanisms, covered in Lessons 2, 6, and 7. Assuming 'everything just goes over the network automatically' is the most common beginner misconception."
      },
      {
        heading: "Where This Project Stands: Setting Honest Boundaries First",
        paragraphs: [
          "The most important part of this lesson is knowing what you can trust today and what remains unverified. The platform classifies capabilities into four explicit states using consistent labels across the UI.",
          "'Available': implemented with code and unit tests in the desktop client or mobile app. 'Not connected': exists on another tier, but telemetry is not yet wired into this web UI. 'Unverified': implemented in code, but not yet fully signed off on physical phone + ESP32 hardware. 'Planned': not started yet.",
          "Specifically today: the full end-to-end flow has not yet been exhaustively validated across physical phones and ESP32 boards; servo/motor actions are unverified; on-phone inference FPS and power draw are not connected to host reports. Subsequent lessons reinforce these boundaries.",
          "This platform never uses fake demo numbers to disguise missing measurements. Where data is absent, the UI displays 'Not collected' or 'Unsupported'—never 0 and never fabricated benchmarks."
        ],
        note: "Seeing 'Unverified' does not mean 'broken.' It means the code and cross-device protocol are aligned, and physical verification on your own hardware is part of the engineering process."
      }
    ],
    demo: {
      type: "none",
      title: "No hands-on lab for this lesson",
      description: "This lesson establishes core concepts without hardware setup. Move straight to Lesson 2 next to connect your phone—every later lab builds on that link."
    },
    checklist: [
      "Explain the difference between image classification and object detection, and confirm this project does classification only",
      "Sketch the 'Phone → Computer → Model Bundle → Phone → Controller' pipeline and specify how each step transfers data",
      "Name at least three capabilities in this project that remain unverified or not yet connected"
    ],
    prerequisites: ["A computer with web access"]
  },

  c2: {
    id: "c2",
    title: "Turning an Old Phone into an Image Capture Device",
    subtitle: "With a shared Wi-Fi network, a repurposed phone streams live camera frames straight to your computer.",
    minutes: 14,
    level: "Beginner",
    goals: [
      "Explain what the two HTTP endpoints on the phone streaming server do",
      "State the default port and the first things to check when connection fails",
      "Understand why browsers cannot directly consume the phone stream and what the local web server does",
      "Recognize that LAN streaming has no authentication and must only be used on trusted networks"
    ],
    sections: [
      {
        heading: "On the Phone: A Tiny Local HTTP Server",
        paragraphs: [
          "Once the project's Android app is installed, the phone exposes a lightweight HTTP server on your local Wi-Fi network—the same HTTP protocol browsers use, repurposed here to serve camera frames.",
          "Only two endpoints matter. GET /ping returns a small status payload reporting whether streaming is active, the resolution, measured camera FPS, and total frames sent. GET /stream serves the live image stream itself.",
          "The default port is 8080. If the phone's LAN IP is 192.168.1.50, opening http://192.168.1.50:8080/ping in your computer's browser displays that status JSON. If /ping loads, network reachability is verified.",
          "The default stream settings are 640×480 resolution, 10 FPS target, and JPEG quality 70. These are configuration defaults, not performance guarantees—actual FPS is measured by the phone and reported via /ping."
        ],
        bullets: [
          "/ping: read-only health and telemetry query",
          "/stream: live camera frame stream endpoint",
          "Default port is 8080; if changed, both phone and host must match"
        ],
        note: "/ping reports one of three states: Idle (preview only, not streaming), Streaming, or Stopped. If it is not Streaming, tap 'Start Streaming' on the phone first."
      },
      {
        heading: "GET /stream: A Self-Refreshing Sequence of JPEG Frames",
        paragraphs: [
          "/stream uses MJPEG: a continuous sequence of standalone JPEG images pushed over one HTTP response, each prefixed with a small header (content type and byte length). The receiver splits frames sequentially to reconstruct live video.",
          "Unlike compressed video files that encode differences across frames, every MJPEG frame is an independent JPEG ready to display immediately—giving low latency and simple parsing at the cost of higher bandwidth.",
          "This project parses the stream strictly: each frame must contain valid JPEG start and end markers. Incomplete frames are counted as invalid and dropped rather than rendering corrupted pixels.",
          "Another critical rule is latest-frame-only semantics: if the host processes slower than the phone sends, older queued frames are discarded instead of building up latency. A rising dropped-frame count reflects skipped stale frames, not broken JPEGs."
        ],
        bullets: [
          "If no new frame arrives for ~3 seconds, the UI marks the stream as stalled and dims the last received frame",
          "Reconnection uses exponential backoff (~1s, 2s, 3s) instead of flooding the LAN",
          "Invalid frames and dropped frames are distinct: invalid means malformed bytes; dropped means valid frames skipped to stay real-time"
        ]
      },
      {
        heading: "On the Computer: Why the Browser Uses a Local Bridge",
        paragraphs: [
          "You might wonder why we cannot just put the phone's /stream URL directly into an HTML <img> tag. There are two reasons.",
          "First, <img> handling of raw multipart streams is inconsistent and prevents per-frame OpenCV processing. Second, the phone's lightweight server does not emit CORS headers, so browsers block cross-origin inspection.",
          "Therefore, the host runs a local web service that connects to the phone, parses the MJPEG stream, records metrics, applies the selected OpenCV mode to the latest frame, and serves single processed JPEGs to the browser.",
          "That same local service also bridges tasks a browser cannot perform on its own: running Python/TensorFlow training and reading/writing dataset images on local disk."
        ],
        bullets: [
          "By default the local web server binds strictly to loopback (127.0.0.1), accessible only from this computer",
          "Sharing the web UI across other LAN devices requires explicitly specifying a bind host",
          "Mobile inference FPS, stage timings, and power consumption have no host data source and are always labeled 'Not collected' or 'Unsupported'"
        ],
        note: "Think carefully before exposing the server beyond loopback: phone streaming has no authentication, so anyone on the same LAN could view the camera feed. Keep usage strictly on trusted local networks."
      },
      {
        heading: "After Connecting: Six Fields in the Status Bar",
        paragraphs: [
          "Establishing a TCP connection is only step one. The status bar expands six fields reported by /ping, each answering a specific diagnostic question.",
          "Read them in order: confirm the state is Streaming, check resolution, then compare Target FPS vs. Actual FPS. Target FPS is only a setting; Actual FPS is what the phone truly achieves."
        ],
        bullets: [
          "State: Streaming, Preview/Idle, or Stopped",
          "Device Name: model string reported by the phone",
          "Width / Height: frame dimensions in pixels",
          "Target FPS: configured target frame rate on the phone",
          "Actual FPS: measured outgoing frame rate reported by the phone",
          "Total Frames: cumulative frame count since streaming began"
        ],
        note: "If Actual FPS falls well below Target FPS, suspect Wi-Fi signal strength or old phone encoding headroom before blaming host code."
      }
    ],
    demo: {
      type: "none",
      title: "No built-in lab for this lesson",
      description: "There is no automated lab widget here, but one essential hands-on check: open your phone's /ping URL in the computer's browser and confirm the JSON response appears. Every lab from Lesson 3 onward depends on that link."
    },
    checklist: [
      "Open the phone's /ping URL in your browser and identify its current state value",
      "State the default port and explain the difference between /ping and /stream",
      "Explain why the browser relies on the local bridge service instead of reading /stream directly",
      "Explain why phone streaming must only be used on a trusted LAN"
    ],
    prerequisites: [
      "A repurposed Android phone with the project app installed",
      "A computer on the same LAN as the phone",
      "A working Wi-Fi network"
    ]
  },

  c3: {
    id: "c3",
    title: "Understanding Grayscale, Edge Detection, and Color Spaces",
    subtitle: "Switch across five live modes in Vision Lab to see what an image looks like to a computer.",
    minutes: 18,
    level: "Beginner",
    goals: [
      "Explain how an image is represented as a grid of numbers in memory",
      "State the purpose of grayscale conversion and the trade-off it makes",
      "Tune Canny's two thresholds and predict how the resulting edge map changes",
      "Use the three HSV components to explain how color-based masking works",
      "Describe the input and output of each of the five vision modes"
    ],
    sections: [
      {
        heading: "To a Program, an Image Is Simply a Grid of Numbers",
        paragraphs: [
          "Zoom far enough into any photo and it dissolves into tiny squares called pixels. Programs do not 'see' pictures—they read tables of numbers storing values for each pixel.",
          "A standard color image stores three numbers per pixel (Blue, Green, Red in OpenCV), each ranging from 0 (darkest) to 255 (brightest). A 640×480 color frame is therefore a grid of 640 × 480 × 3 numbers.",
          "With that mental model, every classic filter makes immediate sense: grayscale merges three numbers into one; edge detection locates sharp jumps between neighboring numbers; color filtering tests whether values fall inside a chosen range.",
          "Each individual 2D grid of numbers is called a channel. Color images have three channels; grayscale images have one."
        ],
        note: "Across this platform we consistently use 'pixel' and 'channel.' Just picture those grids of 0–255 integers whenever you see those terms."
      },
      {
        heading: "Grayscale: Collapsing Three Channels into One",
        paragraphs: [
          "A grayscale image keeps only one luminance number per pixel. Rather than arbitrarily picking one color channel, it computes a weighted sum tuned to human vision—most sensitive to green and least sensitive to blue.",
          "Why discard color? First, compute drops to roughly one-third. More importantly, many algorithms only need shape and contrast—color variations often act as distracting noise when finding edges or structure.",
          "The trade-off is permanent: once converted to grayscale, color information cannot be recovered. That is why grayscale is an optional viewing mode in Vision Lab rather than a forced step.",
          "Notice that switching to Grayscale leaves the parameter panel empty. That is not a missing feature—luminance conversion uses fixed weights with no user-tunable thresholds."
        ],
        bullets: [
          "Benefit: reduces three channels to one, cutting data volume to about one-third",
          "Trade-off: permanently discards color information",
          "Best fit: downstream steps that rely on geometry, contrast, or edges"
        ]
      },
      {
        heading: "Edge Detection: Finding Sharp Changes in Brightness",
        paragraphs: [
          "Intuitively, an edge marks the boundary between an object and its background. Numerically, it appears wherever adjacent pixels change brightness abruptly.",
          "Canny is the classic two-stage edge detector: first it applies a gentle Gaussian blur so sensor noise does not create false edges, then it tracks strong intensity gradients.",
          "Two thresholds control the result: the Low Threshold sets how weak a gradient can still qualify as an edge, while the High Threshold sets how strong a gradient must be to stay unconditionally. Closer thresholds yield cleaner lines but more gaps.",
          "Practical tip: keep the High Threshold fixed first and adjust the Low Threshold. Raising it removes faint clutter; lowering it restores fine detail alongside noise. Aim for continuous outer object contours without messy interiors."
        ],
        bullets: [
          "Thresholds too high: edges break apart and object outlines fail to close",
          "Thresholds too low: noisy textures flood the frame as false edges",
          "Both thresholds span 0–255, matching pixel intensity scale",
          "Blurring comes first to keep random pixel noise from masquerading as edges"
        ]
      },
      {
        heading: "Color Spaces & Contours: Isolating Objects by Color",
        paragraphs: [
          "RGB/BGR works well for displays, but poorly for human color rules: 'dark red' and 'light red' change all three BGR numbers simultaneously, making ranges awkward to specify.",
          "HSV splits color into three intuitive axes: Hue (which color, 0–179 in OpenCV covering the full rainbow), Saturation (color purity, 0–255), and Value (brightness, 0–255).",
          "HSV mode checks every pixel against your H/S/V bounds: matching pixels turn white, non-matching pixels turn black. The resulting binary image is called a mask.",
          "Contours mode goes one step further: it traces connected white blobs in the mask, draws green boundaries and blue bounding rectangles, and marks red centroids. Raising 'Min Contour Area' filters out small noisy specks."
        ],
        bullets: [
          "Mask: a black-and-white image where white marks pixels matching your criteria",
          "Contour: the outer boundary of a connected white region in the mask",
          "Min Contour Area: connected regions smaller than this pixel area are ignored"
        ],
        note: "Lighting shifts Value—and often Saturation too. An object in shadow can drop right out of a fixed HSV range. That is why Lesson 4 emphasizes capturing multiple lighting conditions in your dataset."
      }
    ],
    demo: {
      type: "image-processing",
      title: "Open Vision Lab and switch all 5 modes",
      description: "Vision Lab offers Original, Grayscale, Canny Edges, HSV Color, and Contours, updating the parameter sliders per mode. Preparation: phone streaming active—or load the built-in sample image to practice offline without a phone."
    },
    checklist: [
      "Cycle through all five Vision Lab modes and describe each mode's input and output",
      "Tune Canny thresholds until an object's outline stays continuous",
      "Explain how Hue, Saturation, and Value work together to create a color mask",
      "State what information is lost by grayscale vs. color masking"
    ],
    prerequisites: [
      "A computer",
      "A streaming Android phone (or use the built-in sample image to practice offline)"
    ]
  },

  c4: {
    id: "c4",
    title: "Collecting and Organizing an Image Classification Dataset",
    subtitle: "Classes, capture batches, integrity checks, and splits: turning raw photos into trainable data.",
    minutes: 16,
    level: "Beginner",
    goals: [
      "Describe the structure of an image classification dataset",
      "Explain why datasets must be split by capture batch rather than randomly by single image",
      "Complete the four-step workflow: create, capture, inspect, and split",
      "State recommended sample and batch counts and why scene diversity matters"
    ],
    sections: [
      {
        heading: "What Is a Dataset: Images Paired with Ground-Truth Labels",
        paragraphs: [
          "A classification dataset consists of two parts: a collection of images and the ground-truth class label for each image. Training learns the mapping from pixels to labels.",
          "Here you create a named dataset (such as my-objects) and add classes (such as apple, pear, plum). Images are saved into per-class folders, and class ordering determines numeric label IDs (0, 1, 2, …).",
          "Because class names map directly to folder names, only letters, digits, underscores, hyphens, and dots are allowed—invalid names are rejected immediately on input.",
          "You choose whatever real-world objects you like, subject to one hard rule: at least 2 classes. With only 1 class, a classifier can guess blindly and still score 100%."
        ],
        bullets: [
          "Dataset: a named local workspace on disk",
          "Classes: at least 2; their order defines numeric label indices",
          "Sample: one image paired with its class label"
        ]
      },
      {
        heading: "Capture: One Start-to-Stop Session Equals One Batch",
        paragraphs: [
          "You can capture one frame at a time ('Capture One') or record continuously ('Start Burst' / 'Stop Capture') at a configurable interval (default 500 ms).",
          "The key concept is the capture batch: every image recorded between one Start and Stop belongs to the same batch. Starting a new burst begins a brand-new batch.",
          "Why require multiple batches? Consecutive burst frames are milliseconds apart and nearly identical. If frames from the same burst land in both training and validation splits, validation becomes a leaked copy of training and inflates accuracy artificially.",
          "Therefore this project enforces at least 2 batches per class. Shoot a short batch, pause, change angle, distance, lighting, or background, and record another batch."
        ],
        bullets: [
          "Frame-number deduplication prevents saving identical frames when clicking 'Capture One' repeatedly",
          "'Start Burst' and 'Stop Capture' are mutually exclusive controls with no nagging confirmation dialogs",
          "Intervals below 100 ms rarely add useful diversity because consecutive frames are nearly identical"
        ],
        note: "Recall from Lesson 2 that the receiver keeps only the latest frame. Capture pulls from that exact frame buffer, so what you see on screen is what gets saved."
      },
      {
        heading: "Dataset Health Check: Catching Problems Before Training",
        paragraphs: [
          "Before training, run 'Health Check.' It validates four categories of issues and prints actionable guidance for every finding.",
          "Inspection turns 'I think I have enough photos' into an auditable checklist, saving wasted training runs on broken or unbalanced data."
        ],
        bullets: [
          "Whether the dataset contains at least 2 classes",
          "Whether every class has at least 2 distinct capture batches",
          "Whether every image decodes cleanly (corrupted files are listed individually)",
          "Whether sample counts are severely imbalanced across classes"
        ],
        note: "Severe class imbalance is reported as a warning rather than a hard blocker. If one class vastly outnumbers others, the model tends to over-predict the majority class—try to keep class counts roughly balanced."
      },
      {
        heading: "Splitting: Dividing Train and Validation by Whole Batches",
        paragraphs: [
          "Splitting unlocks once health checks pass. The output is saved to split.json along with the random seed and ratio so any re-run reproduces the exact same split.",
          "Batches are indivisible: every image in a batch goes entirely into training or entirely into validation—never split across both. Splitting is also stratified per class so every class is represented in validation.",
          "If any class has only 1 batch, the platform refuses to split and explains why: without independent batches, validation accuracy cannot be trusted. Better to capture one more batch than to display misleading numbers.",
          "After splitting, verify that train + validation totals match your total valid image count."
        ],
        steps: [
          "Create a new dataset with a clear name (e.g., my-objects)",
          "Add at least 2 classes in your desired label order",
          "Connect your phone, select a class, and capture at least 2 distinct batches per class",
          "Run 'Health Check' and resolve any reported issues",
          "Run 'Split Train / Val' and confirm split.json is generated"
        ],
        note: "Practical sizing guidelines (not hard gates): 20–30 images & 3 batches/class for quick pipeline tests; 80–150 images & 4–6 batches/class for usable models; 200+ images & 6+ batches/class for robustness. Always vary angle, lighting, and background."
      }
    ],
    demo: {
      type: "dataset",
      title: "Open Dataset Workspace",
      description: "Follow Create → Capture → Check → Split in one workspace; unmet prerequisites explain clearly why downstream actions are locked. Preparation: connected phone and real objects (or sample frames just to tour the flow)."
    },
    checklist: [
      "Create a dataset with at least 2 classes and at least 2 batches per class",
      "Explain why the platform refuses to split when a class has only 1 batch",
      "Read all four health-check findings and know how to fix each one",
      "Locate split.json and explain what metadata it records"
    ],
    prerequisites: [
      "A computer",
      "A streaming Android phone",
      "Several real objects to photograph across at least 2 batches per class"
    ]
  },

  c5: {
    id: "c5",
    title: "Understanding Training, Validation, and Overfitting",
    subtitle: "Training is not memorizing answers—the validation split is the guard that prevents cheating.",
    minutes: 20,
    level: "Beginner",
    goals: [
      "Explain why transfer learning works well on small datasets",
      "Distinguish the roles of training and validation splits",
      "Recognize overfitting and name practical ways to mitigate it",
      "List the four default training parameters and explain why CPU is the default",
      "Know that exporting is refused if fewer than 5 training steps ran"
    ],
    sections: [
      {
        heading: "What Training Actually Does: Adjusting Millions of Weights",
        paragraphs: [
          "A neural network is a large set of numbers. Training iteratively nudges those numbers so predictions move closer to ground-truth labels.",
          "Each step repeats a simple loop: feed a mini-batch of images → compute predictions → measure error against labels (called loss) → compute how each weight should shift → apply a small update and repeat.",
          "One full pass over the training set is an epoch. Our default is 15 epochs, meaning the network sees the dataset 15 times. More epochs are not automatically better, as the third section explains.",
          "Training a vision backbone from scratch requires hundreds of thousands of photos. We use transfer learning instead: start from a pretrained MobileNetV3Small that already understands edges, textures, and shapes, replace only its final classifier head, and adapt it to your classes."
        ],
        bullets: [
          "Stage 1: freeze the pretrained backbone and train only the new classification head",
          "Stage 2: unfreeze the final backbone layers and fine-tune gently with a lower learning rate",
          "Learning rate controls step size: too large causes instability; too small stalls progress",
          "After each epoch, evaluate on validation and keep the checkpoint only when validation accuracy improves"
        ],
        note: "Freezing temporarily locks backbone weights. After conversion to mobile format, MobileNetV3Small is only a few megabytes—ideal for older Android phones."
      },
      {
        heading: "Validation Split: The Only Honest Examiner",
        paragraphs: [
          "The training split is study material; the validation split is an unseen exam. True generalization can only be judged on validation—high training accuracy alone may just mean memorization.",
          "That is why Lesson 4 insisted on batch-grouped splitting. If near-duplicate burst frames leak across splits, the exam is compromised and scores look artificially high.",
          "Every epoch logs both loss and validation accuracy. Healthy learning shows falling loss and rising validation accuracy; falling loss paired with flat or dropping validation accuracy signals overfitting.",
          "One hard safety rule: if fewer than 5 training steps completed, export is refused so a barely trained model cannot be packaged by mistake."
        ],
        note: "If validation accuracy looks suspiciously perfect, check your dataset first—verify every class has at least 2 genuinely distinct batches."
      },
      {
        heading: "Overfitting: Memorizing Photos Instead of Concepts",
        paragraphs: [
          "Overfitting happens when a model relies on incidental details ('there is a smudge on the desk corner') instead of general object appearance. Training scores soar, but predictions collapse on fresh scenes.",
          "Three causes dominate: too few samples, too little scene variety (e.g., a single batch), or too many epochs. On small phone datasets, limited variety is usually the main culprit.",
          "Remedies are straightforward: gather new batches with varied lighting, angles, and backgrounds; reduce epochs; or shrink input size so the model focuses on coarser structure.",
          "Defaults are 15 epochs, batch size 16, input size 224 px, and CPU device. With small datasets, 10–15 epochs usually suffice; 224 px matches pretrained weights cleanly, while 160 or 192 px speeds up older phones."
        ],
        bullets: [
          "CPU is the default device: slower than GPU, but deterministic and broadly reproducible",
          "A GPU selector appears only when a real GPU is detected—never as a fake disabled option",
          "Optional training dependencies are isolated from base runtime; missing packages display exact install instructions",
          "Cancellation is cooperative: checked at step boundaries so training exits cleanly without corrupting artifacts"
        ],
        note: "Reproducibility means the same dataset and parameters yield consistent runs—random seeds are saved in the run metadata."
      },
      {
        heading: "From Training Complete to Ready for Export",
        paragraphs: [
          "When training finishes, the summary reports best validation accuracy, best epoch, and total elapsed time—strictly from your real run, never placeholder figures.",
          "Export unlocks once training completes with enough steps. Clicking Export runs one more mandatory gate: conversion consistency verification, covered in Lesson 6. If verification fails, export refuses to emit a broken bundle.",
          "You can cancel a run at any time and adjust settings afterwards; parameters stay locked while a run is active."
        ],
        steps: [
          "Confirm your dataset passed health checks and generated split.json",
          "Review the four training parameters: epochs, batch size, input size, and device",
          "Click 'Start Training' and watch the loss and validation accuracy curves",
          "Inspect the summary for signs of overfitting; add batches and retrain if needed",
          "Once step count is sufficient, proceed to export"
        ]
      }
    ],
    demo: {
      type: "training",
      title: "Open Model Training",
      description: "Shows readiness checks, four training parameters, live progress, curves, and logs. Training runs in a background thread and can be cancelled safely. Requires a split dataset and installed training dependencies (first run may download pretrained weights)."
    },
    checklist: [
      "Explain the roles of training vs. validation splits and why only validation reflects generalization",
      "Give an example of overfitting and name two ways to reduce it",
      "List the four default training parameters and explain why CPU is used by default",
      "State what happens if you try to export after fewer than 5 training steps"
    ],
    prerequisites: [
      "A computer",
      "A dataset that has passed health checks and batch splitting",
      "Optional training dependencies installed (internet needed once to fetch pretrained weights)"
    ]
  },

  c6: {
    id: "c6",
    title: "Model Export and On-Device Offline Inference",
    subtitle: "Consistency verification is the final quality gate before your model runs offline on the phone.",
    minutes: 16,
    level: "Beginner",
    goals: [
      "State the two consistency verification metrics and their pass thresholds",
      "List the five files inside a model bundle and what each one does",
      "Complete the three deployment steps: copy, import, and run inference",
      "Explain why inference works offline while sending hardware commands still needs LAN Wi-Fi"
    ],
    sections: [
      {
        heading: "Why We Verify Before Emitting a Model Bundle",
        paragraphs: [
          "The training model and the mobile model are not the same file format. Export converts the Keras model into TFLite and compresses 32-bit weights to float16 for smaller size and faster execution.",
          "Because conversion and quantization can alter predictions, the exporter feeds a fixed set of validation images through both the original Keras model and the converted TFLite model to compare outputs.",
          "Two strict thresholds must pass: maximum absolute error ≤ 0.05, and Top-1 agreement ≥ 98% (converted top class matches original top class). Only when both pass is the bundle created.",
          "If either check fails, export refuses to package the model and advises verifying that preprocessing matches training—preventing silently broken bundles."
        ],
        bullets: [
          "Preprocessing: the exact sequence converting raw images to model input (size, color order, normalization)",
          "Preprocessing mismatches are the #1 cause of rejected imports",
          "Both thresholds are enforced in code; pass/fail results come directly from measured comparisons"
        ]
      },
      {
        heading: "The Model Bundle: A Self-Describing Archive",
        paragraphs: [
          "Export writes a single .pvlmodel.zip archive containing five coordinated files so the Android app knows everything needed to run the model safely.",
          "Keep the filename and .pvlmodel.zip extension intact—do not unzip and re-zip it, or import validation will reject it."
        ],
        bullets: [
          "model.tflite: the converted mobile model binary",
          "manifest.json: preprocessing contract (input size, tensor layout, color order, normalization, metadata)",
          "labels.json: ordered class labels mapping output indices to class names",
          "consistency.json: recorded Keras-vs-TFLite consistency verification results",
          "README.txt: human-readable summary including pretrained weight provenance and license"
        ],
        note: "manifest.json is the shared contract between host and phone. If import is rejected, inspect it first: any mismatch in input size, color order, normalization, or contract version causes an explicit rejection with reason."
      },
      {
        heading: "Three Steps to Move the Model onto Your Phone",
        paragraphs: [
          "None of these cross-device file steps happen silently inside the browser. The web UI provides paths, bundle metadata, and a verification checklist—never fake one-click push buttons.",
          "Step 1: locate the exported .pvlmodel.zip in your local training output folder. Step 2: copy it over USB (or local transfer) to phone storage without renaming or extracting. Step 3: tap 'Import Model Bundle' inside the Android app and select the zip file.",
          "During import, the Android app validates seven contract checks: bundle version, required files present, tensor shape vs. declared size, supported color/layout/normalization, preprocessing contract version, class count ≥ 2 matching output dimension, and sensible file size. Any failure returns a clear message without crashing.",
          "Once imported, the phone displays model name, input specs, class list, and consistency rate. Tap 'Start Inference' to view live predictions, confidence, inference FPS, completed/dropped frames, and preprocess/inference/postprocess timings."
        ],
        steps: [
          "Confirm the exported .pvlmodel.zip exists on your computer and note its full path",
          "Copy the zip file to your Android phone via USB while keeping its exact filename",
          "Import the bundle in the Android app and confirm all 7 contract checks pass",
          "Tap 'Start Inference' and verify predictions respond live to camera views"
        ],
        note: "Streaming and local inference are mutually exclusive in the Android app: starting inference stops streaming automatically because older phones cannot open two camera pipelines simultaneously."
      },
      {
        heading: "What 'Offline' Means: Separating Two Distinct Links",
        paragraphs: [
          "After importing the model, you can disconnect the computer and turn off Wi-Fi—the phone still classifies frames completely offline because camera capture, preprocessing, inference, and display all execute locally.",
          "Networking is only needed for a separate step: sending control commands from the phone to an external ESP32 hardware controller over LAN.",
          "Evaluate offline inference and hardware actuation separately: offline inference is implemented on-device, whereas the physical phone-to-ESP32 hardware chain still awaits full end-to-end validation (Lesson 7).",
          "Know the web UI boundary too: Deployment shows artifacts, paths, and checklists. Actual import and inference metrics stay on the phone, so host web fields display 'Not collected.'"
        ],
        note: "'Not collected' differs from 'Unsupported': Not collected means the event happens elsewhere and is not yet wired to the host; Unsupported means the feature is intentionally not implemented. Lesson 8 expands on this distinction."
      }
    ],
    demo: {
      type: "deploy",
      title: "Open On-Device Deployment Guide",
      description: "Walks through Export → Copy to Phone → Import → Offline Inference, displaying real local bundle metadata, the 5 required files, and the 7 Android import checks."
    },
    checklist: [
      "State both consistency verification thresholds and what happens if either fails",
      "List all five files in .pvlmodel.zip and explain why manifest.json is essential",
      "Import a model bundle on your phone and know what to inspect if rejected",
      "Verify inference keeps working with Wi-Fi off, and explain why hardware commands still require LAN"
    ],
    prerequisites: [
      "A computer",
      "A trained model bundle that passed consistency verification",
      "A repurposed Android phone (with the project app) and a USB cable"
    ]
  },

  c7: {
    id: "c7",
    title: "Connecting Recognition Results to Physical Hardware",
    subtitle: "Commands track four distinct states because 'received' and 'physically actuated' are not the same thing.",
    minutes: 15,
    level: "Beginner",
    goals: [
      "Define all four command states and explain why they must never be conflated",
      "Manually toggle an LED and visually confirm the physical state change",
      "Explain why automated trigger toggles do not appear in the host web UI",
      "State the four disconnect/reconnect safety policies"
    ],
    sections: [
      {
        heading: "The Chain: Who Sends Commands and Who Moves",
        paragraphs: [
          "The hardware chain has three links: the phone classifies a frame → trigger rules decide whether to emit a command → the controller receives the command and drives an LED. Break any link and nothing happens.",
          "The controller is an ESP32 board wired to an LED (long leg through a current-limiting resistor to GPIO, short leg to GND). It hosts a small LAN HTTP server on port 8081 waiting for commands.",
          "Each command is a structured JSON payload carrying protocol version, globally unique request ID, target device, action, and parameters. The controller replies with the matching request ID.",
          "The computer's role here is configuration and debugging: it implements the exact same protocol so you can test commands and receipts. True automated triggering runs on the phone—because the host has no mobile classification stream, the web UI intentionally omits fake automation switches."
        ],
        bullets: [
          "Phone talks directly to the controller over shared Wi-Fi without routing through the PC",
          "Connecting sends a read-only status query first without moving any actuator",
          "Supported web actions are LED on/off, brightness, stop, and status query; unverified servos/motors are rejected by the server"
        ],
        note: "A current-limiting resistor is mandatory to protect the GPIO pin. Compute (supply voltage − LED forward drop) / target current, then pick the next larger standard resistor value."
      },
      {
        heading: "Four Command States: Never Skip a Tier",
        paragraphs: [
          "Every command passes through four explicit states with very different levels of certainty.",
          "Key rule: when hardware only confirms receipt, the UI must display 'received'—never 'executed.' Because a plain LED has no optical feedback sensor, firmware reports 'received'; you verify illumination with your own eyes.",
          "For time-taking actuators like servos or motors, the rule is stricter still: 'executed' must wait until physical completion is confirmed, otherwise premature 'success' badges invite dangerous double-triggers."
        ],
        bullets: [
          "sent: request transmitted; awaiting any reply",
          "received: controller acknowledged receiving the command",
          "executed: controller confirmed physical action completion (used only when hardware can verify it)",
          "failed: timed out, unreachable, or invalid action/parameters"
        ],
        note: "Any UI claiming 'Executed' when firmware only replied 'received' is wrong by design here. Likewise, commands stuck in 'sent' usually indicate wrong IP/port, subnet mismatch, or firewall blocking."
      },
      {
        heading: "Verify Manually First, Automate Second",
        paragraphs: [
          "Always test manually first: click 'LED On' and 'LED Off' and confirm visually that the LED responds. Only then are wiring, power, Wi-Fi, and firmware verified.",
          "Automated rules run on the phone: target class confirmed across N consecutive frames above threshold → turn on; absent for N frames → turn off; wait through a cooldown window before firing again.",
          "Three safeguards prevent erratic flickering: consecutive confirmation (ignores single-frame glitches), hysteresis (separate on/off thresholds prevent chatter near the boundary), and cooldown (rate-limits actuation). Commands fire only on state transitions, never every frame.",
          "Rule parameters currently use built-in defaults while the mobile rule-tuning UI is still pending—so you will not find non-functional sliders on the web page."
        ],
        bullets: [
          "Idempotent action: repeating 'LED On' produces the same end state",
          "Non-idempotent motion: repeating relative motor commands can overshoot or cause damage",
          "Stopping automation resets rule state and halts future triggers while leaving the current LED state intact"
        ],
        note: "Hysteresis uses a higher confidence threshold to turn on and a lower one to turn off—standard engineering practice to prevent oscillation near a single cutoff."
      },
      {
        heading: "Disconnects & Reconnects: Better Idle Than Unpredictable",
        paragraphs: [
          "Networks drop. Our guiding safety principle is simple: better to do nothing than to act unexpectedly.",
          "'No replay' means commands that fail while offline stay failed—they are never queued to fire later upon reconnection when you may no longer be watching."
        ],
        bullets: [
          "Commands issued during disconnects fail immediately—never buffered or replayed",
          "Duplicate deliveries are deduplicated by request ID so actions never execute twice",
          "Only idempotent LED actions retry (at most 2 times); motion actuators never auto-retry",
          "Firmware includes a watchdog timer that automatically shuts off the LED after prolonged silence"
        ],
        note: "Honest status: physical ESP32 + LED actuation and direct phone-to-controller linkage have not yet completed full physical sign-off. Code, protocols, and unit tests for serialization, deduplication, and retries are aligned, awaiting verification on your hardware. Never drive servos or motors directly from GPIO pins—use an external power supply and driver board."
      }
    ],
    demo: {
      type: "hardware",
      title: "Open Hardware Control",
      description: "Connect to a LAN ESP32 controller (starting with a read-only status probe) or use the built-in software simulator to practice manual LED commands and 4-state receipts. Note: simulator passes do not replace physical hardware verification."
    },
    checklist: [
      "Name all four command states and explain why 'received' must never be labeled 'executed'",
      "Toggle an LED manually and confirm the physical state change visually",
      "Explain why automated trigger switches do not exist on the web page",
      "List the four disconnect/reconnect safety policies"
    ],
    prerequisites: [
      "An ESP32 development board and an LED (with current-limiting resistor)",
      "Controller firmware flashed and joined to the same Wi-Fi network as the phone",
      "A repurposed Android phone with an imported model"
    ]
  },

  c8: {
    id: "c8",
    title: "Understanding Frame Rate, Latency, and Power Consumption",
    subtitle: "Report only what is truly measured; mark uncollected metrics as 'Not collected,' never 0.",
    minutes: 14,
    level: "Beginner",
    goals: [
      "Distinguish where capture FPS, receive FPS, and display FPS are measured",
      "Explain why subtracting timestamps from two unsynchronized devices does not measure latency",
      "Identify which metrics are not yet connected and which one is unsupported",
      "Read a performance report critically and tell which numbers are trustworthy"
    ],
    sections: [
      {
        heading: "Frame Rate: Three Distinct FPS Numbers",
        paragraphs: [
          "Frame rate counts frames processed per second. Three different points along the pipeline count frames, and each answers a different diagnostic question.",
          "Normally the three numbers step down gently or stay close: the host cannot receive faster than the phone captures, and the browser cannot display faster than the host processes. A sharp drop between capture and receive points to network or decode bottlenecks; a drop between receive and display points to rendering or browser polling.",
          "Alongside FPS is dropped frames—valid older frames intentionally skipped because the receiver keeps only the latest frame to prevent latency buildup. High drops indicate consumer lag, not corrupted packets."
        ],
        bullets: [
          "Capture FPS: outgoing stream speed measured on the phone and reported via /ping",
          "Receive FPS: frames per second decoded cleanly by the host server",
          "Display FPS: frames per second actually painted in the browser viewport",
          "Dropped Frames: stale valid frames discarded to keep display real-time, not malformed frames"
        ],
        note: "All three FPS metrics are real measurements. When no phone is connected, they show 'Not collected' rather than 0 so averages and charts are never skewed."
      },
      {
        heading: "Latency: Why You Cannot Subtract Two Device Clocks",
        paragraphs: [
          "Latency is the time elapsed from event to observation. Subtracting 'time seen on PC' minus 'time captured on phone' sounds easy—until you remember the two devices run independent, unsynchronized clocks.",
          "Clock skew between phone and PC often exceeds the true network latency itself, making cross-device subtraction physically meaningless. This platform strictly forbids subtracting raw timestamps across devices.",
          "What you can measure reliably is single-device intervals using a monotonic clock—a timer guaranteed to move forward regardless of wall-clock NTP jumps.",
          "True end-to-end latency requires hardware-aligned instrumentation. Today the phone measures its own three inference stages locally, while host reports only record verified host-side transport metrics."
        ],
        bullets: [
          "Monotonic clock: a strictly forward timer immune to system clock adjustments",
          "Three mobile stages: preprocess, inference, and postprocess measured separately on-device",
          "Frame interval: elapsed time between consecutive frames on the same clock",
          "Warmup: settling window before formal sampling begins"
        ]
      },
      {
        heading: "Power Consumption: Unsupported—Never Fake It from Battery %",
        paragraphs: [
          "Power is energy consumed per second. Measuring it honestly requires real current and voltage telemetry.",
          "This platform does not measure phone power draw. The host has no current sensor access, so power is permanently labeled 'Unsupported' with no numeric value.",
          "In particular, never estimate wattage from coarse battery-percentage drops: battery readouts depend heavily on temperature, aging, and non-linear curves, producing errors larger than the signal itself.",
          "If power telemetry is ever added in the future, it must come from an explicit hardware data source and strictly separate measured meter readings, modeled estimates, and coarse battery deltas."
        ],
        bullets: [
          "'Unsupported': intentionally out of scope right now",
          "'Not collected': exists on another tier, not yet wired into host reports",
          "Neither equals 0, and neither should ever be filled with guesses"
        ]
      },
      {
        heading: "How to Read an Honest Performance Report",
        paragraphs: [
          "An honest report today looks like this: Capture & Transport shows real numbers measured by the host; Inference & Timings shows 'Not collected'; Hardware Control shows 'Not collected'; Power shows 'Unsupported.'",
          "Always verify measurement scope first: where was each metric counted (phone self-report, host parser, or browser paint callback)? Never compare numbers taken under different definitions.",
          "Next check sample count and test setup: our sampler follows Warmup → Fixed Duration → Fixed Config, sampling once per second after warmup. Too short a warmup or moving the camera mid-run makes runs incomparable.",
          "Finally verify that missing metrics appear as null/'Not collected'—never silently coerced into 0."
        ],
        steps: [
          "Connect your phone and confirm live streaming is stable",
          "Set warmup seconds and test duration while keeping the scene steady",
          "Start sampling and wait for completion (or stop manually)",
          "Inspect each domain separately, checking scope and sample counts",
          "Export CSV, TXT summary, or structured JSON to your local export folder"
        ]
      }
    ],
    demo: {
      type: "performance",
      title: "Open Performance Analysis",
      description: "Runs Warmup → Timed Sampling → Export using real host-measured capture/receive/display FPS and drops, while explicitly marking uncollected mobile/hardware timings and unsupported power."
    },
    checklist: [
      "Identify where capture FPS, receive FPS, and display FPS are each measured",
      "Explain why subtracting timestamps from phone and PC cannot measure latency",
      "Point out which report fields should read 'Not collected' and which reads 'Unsupported'",
      "Explain why missing data must stay null/'Not collected' instead of 0"
    ],
    prerequisites: [
      "A computer",
      "A connected, streaming Android phone"
    ]
  }
};

window.PVL_OPEN_SOURCE_EN = [
  {
    id: "opencv",
    title: "Process Your First Image",
    project: "OpenCV",
    category: "Image Processing",
    level: "Beginner",
    repo: "https://github.com/opencv/opencv",
    entry: "https://docs.opencv.org/4.x/d6/d00/tutorial_py_root.html",
    entryLabel: "OpenCV-Python Tutorials",
    language: "English docs, Python examples",
    lessons: ["c1", "c3"],
    practice: "lab",
    practiceLabel: "Compare in Vision Lab",
    why: "Every filter in Vision Lab—grayscale, Canny edges, HSV masking, and contours—maps directly to core OpenCV algorithms and tutorials here.",
    prepare: "Able to run basic Python scripts; read Lessons 1 and 3 first. No phone required.",
    steps: [
      "Start with image loading and display to verify dimensions and channel order.",
      "Try grayscale conversion, Canny edge detection, and HSV color filtering in sequence.",
      "Swap in your own photo and record how each parameter shift changes the output."
    ],
    result: "Save original, grayscale, and edge outputs of the same photo and explain what your HSV filter kept.",
    note: "Focus on core operations and image processing tutorials—no need to build the entire OpenCV repository from source."
  },
  {
    id: "sklearn",
    title: "Learn How to Validate Models Honestly",
    project: "scikit-learn",
    category: "Data & Validation",
    level: "Foundational",
    repo: "https://github.com/scikit-learn/scikit-learn",
    entry: "https://scikit-learn.org/stable/common_pitfalls.html",
    entryLabel: "Common Pitfalls & Data Leakage",
    language: "English docs, Python examples",
    lessons: ["c4", "c5"],
    practice: "dataset",
    practiceLabel: "Audit Splits in Dataset Workspace",
    why: "High training scores do not guarantee generalization on fresh photos. Understand data leakage first to see why this platform splits strictly by capture batch.",
    prepare: "Familiar with classes, training splits, and validation splits; read Lessons 4 and 5 first. No phone required.",
    steps: [
      "Read the data leakage examples in Common Pitfalls.",
      "Trace why data must be split before fitting any preprocessing.",
      "Inspect your own capture batches so consecutive burst frames never span both train and val."
    ],
    result: "Document your dataset splitting rationale and identify one mistake that would artificially inflate validation accuracy.",
    note: "This is validation methodology reference material, not our neural training backend; never replace batch-grouped splitting with naive random splitting."
  },
  {
    id: "transfer",
    title: "Train Your Own Image Classifier",
    project: "TensorFlow Docs",
    category: "Model Training",
    level: "Intermediate",
    repo: "https://github.com/tensorflow/docs",
    entry: "https://www.tensorflow.org/tutorials/images/transfer_learning",
    entryLabel: "Transfer Learning Tutorial",
    language: "English/Chinese tutorial, Python Notebook",
    lessons: ["c4", "c5"],
    practice: "train",
    practiceLabel: "Experiment in Model Training",
    why: "Extracting features from a pretrained backbone and training a custom classification head mirrors how this platform trains lightweight classifiers.",
    prepare: "Comfortable running Python and train/val splits; prepare a standalone TensorFlow learning environment.",
    steps: [
      "Read the distinction between feature extraction and fine-tuning before running the official notebook.",
      "Inspect which weights update while the base backbone is frozen.",
      "Compare the notebook's curves against your local platform training logs."
    ],
    result: "Explain frozen layers, data augmentation, and overfitting, and save one training curve with your analysis.",
    note: "The official tutorial uses MobileNetV2 whereas this platform uses MobileNetV3Small—do not copy preprocessing or export steps blindly. Internet access is needed to download datasets/weights."
  },
  {
    id: "tflite",
    title: "Trace On-Device Image Classification",
    project: "TensorFlow Examples",
    category: "Phone Deployment",
    level: "Intermediate",
    repo: "https://github.com/tensorflow/examples",
    entry: "https://github.com/tensorflow/examples/blob/master/lite/examples/image_classification/android/README.md",
    entryLabel: "Android Image Classification Sample",
    language: "English docs, Kotlin examples",
    lessons: ["c6", "c8"],
    practice: "deploy",
    practiceLabel: "Check Bundle Spec in Deployment",
    why: "Follow camera input, image preprocessing, interpreter invocation, and class output end-to-end to understand offline mobile inference.",
    prepare: "Understand model input specs and labels; basic Kotlin and Android Studio familiarity.",
    steps: [
      "Check environment requirements in the README, then locate where camera frames enter the classifier.",
      "Verify input dimensions, color order, normalization, and label indexing.",
      "Compare against our bundle manifest and separate preprocess time from inference time."
    ],
    result: "Diagram one full mobile inference dataflow and list every parameter you must check before importing a custom model.",
    note: "This upstream sample targets legacy Android Studio / TFLite toolchains and Android 6.0+. Use it for source reading; it is not guaranteed to drop directly onto Android 5.0 phones or our bundle format."
  },
  {
    id: "esp32",
    title: "Drive Hardware from an HTTP Request",
    project: "ESP-IDF",
    category: "Hardware Control",
    level: "Intermediate",
    repo: "https://github.com/espressif/esp-idf",
    entry: "https://github.com/espressif/esp-idf/blob/master/examples/protocols/http_server/simple/README.md",
    entryLabel: "Simple HTTP Server Example",
    language: "English docs, C examples",
    lessons: ["c7", "c8"],
    practice: "hardware",
    practiceLabel: "Inspect Receipts in Hardware Control",
    why: "See how a microcontroller receives an HTTP request, then design reliable LED actuation with honest execution receipts.",
    prepare: "ESP32 board, USB cable, and ESP-IDF environment; read Lesson 7 first.",
    steps: [
      "Run the official HTTP Server example to confirm Wi-Fi and request/response flow.",
      "Read the URI handler to see how incoming requests map to device code.",
      "Compare with our hardware protocol to separate sent, received, and executed states."
    ],
    result: "Explain why an HTTP 200 response does not prove an LED lit up, and list the receipt fields a controller needs.",
    note: "The official sample demonstrates HTTP routing only—you must add GPIO control, command deduplication, and explicit receipts yourself."
  },
  {
    id: "camera",
    title: "Elective: Build Custom Android Camera Capture",
    project: "Android Camera Samples",
    category: "Camera Development",
    level: "Elective",
    repo: "https://github.com/android/camera-samples",
    entry: "https://github.com/android/camera-samples/blob/main/README.md",
    entryLabel: "Current Camera Samples Directory",
    language: "English docs, Kotlin / Compose examples",
    lessons: ["c2", "c6"],
    practice: "lab",
    practiceLabel: "Connect Phone in Vision Lab",
    why: "If you want to customize the Android app itself, study official samples for preview, still capture, and frame analysis.",
    prepare: "Kotlin and Android development background. Optional if you only use the bundled Android app.",
    steps: [
      "Browse the current README sample index and start with Take a Photo.",
      "Compare Camera2 and CameraX capture pipelines, then inspect frame-analysis samples.",
      "Map out camera capture, JPEG encoding, and network streaming as separate responsibilities."
    ],
    result: "Distinguish camera capture, frame processing, and streaming, and trace where each frame originates.",
    note: "The main branch reorganized older paths (such as Camera2Basic). Modern sample SDK floors differ from our legacy Android target—check module Gradle settings before modifying."
  }
];

window.PVL_SOURCE_GUIDES_EN = {
  opencv: {
    equipment: "Computer only",
    focus: "Understand pixels, color spaces, and edges",
    concepts: [
      ["Channel Order", "OpenCV loads color images as BGR by default—confirm channel order before converting colors."],
      ["Grayscale", "Collapses color into luminance so structure and contrast stand out clearly."],
      ["Thresholds", "Filter cutoffs that directly control which pixels or edges survive."]
    ],
    reading: [
      ["Changing Colorspaces", "https://docs.opencv.org/4.x/df/d9d/tutorial_py_colorspaces.html", "Study cvtColor first, then see how inRange constructs a binary color mask."],
      ["Canny Edge Detection", "https://docs.opencv.org/4.x/da/d22/tutorial_py_canny.html", "Observe how hysteresis thresholds shape edge continuity before diving into full math."]
    ],
    workshop: {
      title: "Isolate a Colored Object on Your Desk",
      brief: "Take one desk photo containing a colorful mug or pen against ordinary clutter, and compare multiple filters on the exact same image.",
      tasks: [
        "Record image dimensions and channel count, then save a grayscale copy.",
        "Generate two Canny edge maps with different threshold pairs and note the clearest difference.",
        "Tune HSV bounds to preserve the target object while suppressing background pixels."
      ],
      outputs: ["Original & grayscale images", "Two Canny edge maps at different thresholds", "HSV bounds with a brief effectiveness note"]
    },
    checks: [
      "Do the same HSV bounds hold steady under different room lighting?",
      "Did you recognize an object class, or just pixels matching a color interval?",
      "Which structural details remain clear even in grayscale?"
    ],
    pitfalls: [
      ["Colors look swapped", "Verify BGR vs. RGB order before suspecting conversion logic."],
      ["Edges look overly fragmented or empty", "Hold the photo constant and vary one threshold pair at a time while checking noise and lighting."]
    ]
  },
  sklearn: {
    equipment: "Computer only",
    focus: "Make validation scores hold up on fresh photos",
    concepts: [
      ["Data Leakage", "When validation information influences training, reported accuracy becomes overly optimistic."],
      ["Capture Batch", "Near-identical frames shot in one burst must be treated as a single correlated group."],
      ["Independent Validation", "Held-out data should simulate real future use, not repeat training shots."]
    ],
    reading: [
      ["Common Pitfalls & Leakage", "https://scikit-learn.org/stable/common_pitfalls.html", "Focus on why splitting must precede fitting any transformation."],
      ["Cross-Validation for Grouped Data", "https://scikit-learn.org/stable/modules/cross_validation.html#cross-validation-iterators-for-grouped-data", "Understand group isolation and relate it directly to capture batches."]
    ],
    workshop: {
      title: "Run a Split Audit on Your Own Dataset",
      brief: "Pick two target classes, group photos from the same session/scene into batches, and verify group isolation before trusting accuracy.",
      tasks: [
        "List every capture batch per class and flag burst sequences with near-duplicate frames.",
        "Run a batch-grouped split in Dataset Workspace and confirm zero batch overlap.",
        "Reserve a fresh shooting scene and write a plan to test your model against it."
      ],
      outputs: ["Class & batch inventory", "Train / validation split record", "Fresh-scene evaluation plan"]
    },
    checks: [
      "What breaks if frames from one burst enter both train and validation?",
      "Why shouldn't preprocessing parameters be fitted on the full dataset before splitting?",
      "How does a newly photographed scene expose gaps in your original validation split?"
    ],
    pitfalls: [
      ["Great validation score, poor live results", "Check whether training and validation share identical backgrounds, lighting, or near-duplicate frames."],
      ["Mistaking scikit-learn helpers for platform code", "Learn the isolation principle here; Continuum uses its own batch-grouped splitter."]
    ]
  },
  transfer: {
    equipment: "Computer + training environment",
    focus: "Understand transfer learning rather than just clicking Start",
    concepts: [
      ["Feature Extraction", "Reuse general visual features from a pretrained backbone while training a new classifier head."],
      ["Freeze vs. Fine-Tune", "Freezing locks backbone weights; fine-tuning unlocks top layers with a smaller learning rate."],
      ["Overfitting", "Falling training loss does not guarantee rising validation performance."]
    ],
    reading: [
      ["Transfer Learning Tutorial", "https://www.tensorflow.org/tutorials/images/transfer_learning", "Read in order: data setup, frozen training, then fine-tuning."],
      ["Official Notebook Source", "https://github.com/tensorflow/docs/blob/master/site/en/tutorials/images/transfer_learning.ipynb", "Locate the base model definition, trainable flags, and curve plotting cells."]
    ],
    workshop: {
      title: "Write a 2-Class Training Experiment Log",
      brief: "Run one real training job on batch-split data, record exact parameters and results, and explain the curves using the official tutorial.",
      tasks: [
        "Log classes, batches, split counts, and hyperparameters for reproducibility.",
        "Inspect training vs. validation curves and mark where they begin to diverge.",
        "Formulate one hypothesis for the next iteration (e.g., new background) changing one variable at a time."
      ],
      outputs: ["Training configuration log", "Actual curve screenshot or metrics", "Single-variable hypothesis for next round"]
    },
    checks: [
      "Which layers had trainable weights during your run?",
      "When validation accuracy plateaus or drops, will adding more epochs help?",
      "What preprocessing differences must you check between tutorial models and MobileNetV3Small?"
    ],
    pitfalls: [
      ["Copying tutorial input scaling blindly", "Always verify model-specific preprocessing; MobileNetV2 and MobileNetV3Small can differ."],
      ["Over-tuning directly on validation", "Keep an independent test set so you don't indirectly memorize validation."]
    ]
  },
  tflite: {
    equipment: "Android phone + dev environment",
    focus: "Verify the end-to-end data contract from camera to label",
    concepts: [
      ["Preprocessing", "Input dimensions, crop, color order, and value scaling must match training exactly."],
      ["Label Mapping", "Output vector indices only yield valid names when aligned with the exact labels order."],
      ["Stage Timings", "Measure image preparation, model execution, and UI rendering separately."]
    ],
    reading: [
      ["Sample Requirements README", "https://github.com/tensorflow/examples/blob/master/lite/examples/image_classification/android/README.md", "Check legacy toolchain and Android version requirements first."],
      ["CameraFragment.kt", "https://github.com/tensorflow/examples/blob/master/lite/examples/image_classification/android/app/src/main/java/org/tensorflow/lite/examples/imageclassification/fragments/CameraFragment.kt", "Trace how camera analyzer callbacks feed frames into the classifier."]
    ],
    workshop: {
      title: "Write an Input/Output Contract Checklist",
      brief: "Start from your exported bundle manifest, then cross-check against the Android sample to trace the full dataflow.",
      tasks: [
        "Document input size, color order, normalization, crop mode, and label order.",
        "Map each item to its handler in the sample source and flag open questions.",
        "Record real measurements on a compatible phone, or keep an explicit pending-verification list."
      ],
      outputs: ["Input/output contract checklist", "Camera-to-prediction dataflow diagram", "Measured run log or explicit verification checklist"]
    },
    checks: [
      "Does matching input tensor shape alone guarantee matching preprocessing?",
      "What happens if all class names exist but appear in a different order?",
      "Why is model inference time not equal to full pipeline FPS?"
    ],
    pitfalls: [
      ["Shuffled class labels after import", "Check output index vs. labels.json order before doubting model accuracy."],
      ["Assuming upstream sample compatibility equals legacy phone support", "Check each sample's own SDK and device requirements separately."]
    ]
  },
  esp32: {
    equipment: "ESP32 board + USB cable",
    focus: "Separate network delivery from physical actuation",
    concepts: [
      ["Request Routing", "HTTP servers map each URI to a handler function that parses inputs and writes a response."],
      ["Execution Receipt", "Receiving an HTTP payload does not prove a physical actuator completed its action."],
      ["Idempotency & Deduplication", "Retrying the same command ID must never double-trigger unwanted side effects."]
    ],
    reading: [
      ["Simple HTTP Server main.c", "https://github.com/espressif/esp-idf/blob/master/examples/protocols/http_server/simple/main/main.c", "Trace URI registration, body reading, and response generation."],
      ["HTTP Server API Guide", "https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/protocols/esp_http_server.html", "Use as a targeted API lookup without expanding into a full cloud stack."]
    ],
    workshop: {
      title: "Diagram an LED Command Lifecycle",
      brief: "Get the official HTTP sample replying first, then design GPIO actuation and explicit receipt states matching our protocol.",
      tasks: [
        "Confirm Wi-Fi connectivity and capture one real HTTP request/response pair.",
        "Define the role of request_id, target action, and execution receipt.",
        "Specify UI states for duplicate requests, disconnects, and actuation failures."
      ],
      outputs: ["Captured request/response log", "Command lifecycle diagram", "Handling spec for three failure modes"]
    },
    checks: [
      "When HTTP returns 200 OK, how do you know the LED physically turned on?",
      "How should the device respond if the same request_id arrives twice?",
      "After stopping automation, could queued commands still execute?"
    ],
    pitfalls: [
      ["Treating HTTP success as physical completion", "Report distinct receipt states based on what the firmware can actually confirm."],
      ["Retrying every failure blindly", "Check whether an action is idempotent before adding deduplication and retry logic."]
    ]
  },
  camera: {
    equipment: "Android dev environment (elective)",
    focus: "Understand camera lifecycle and frame-processing ownership",
    concepts: [
      ["Camera Capture", "CameraDevice and capture sessions manage hardware lifecycle and frame delivery."],
      ["Frame Processing", "Consumers must account for throughput, buffer release, and backpressure."],
      ["Network Streaming", "JPEG encoding and HTTP push belong outside low-level camera control."]
    ],
    reading: [
      ["Current Samples Index", "https://github.com/android/camera-samples/blob/main/README.md", "Start with Take a Photo, then inspect Camera2 and image analysis modules."],
      ["Camera2 Overview", "https://developer.android.com/media/camera/camera2", "Understand Camera2's low-level control model compared to CameraX."]
    ],
    workshop: {
      title: "Sketch a Responsibility Map for Mobile Capture",
      brief: "Study a basic capture sample and separate JPEG encoding + network streaming cleanly from camera lifecycle code.",
      tasks: [
        "Trace permissions, camera open, and resource teardown timings.",
        "Compare inputs/outputs across preview, still capture, and frame analysis.",
        "Diagram capture → encode → send and decide how to handle slow consumers."
      ],
      outputs: ["Camera lifecycle notes", "Capture / encode / send architecture diagram", "Legacy device compatibility checklist"]
    },
    checks: [
      "Which camera resources must be released when backgrounding or leaving the screen?",
      "If frame processing slows down, is queuing every frame a good idea?",
      "Why shouldn't Camera2 API availability be confused with a sample app's minSdk?"
    ],
    pitfalls: [
      ["Following outdated sample paths", "Always start from the main branch README to locate active modules."],
      ["Unbounded frame queues", "Define latency bounds first, then drop stale frames and release buffers promptly."]
    ]
  }
};

window.PVL_OPEN_SOURCE_EN.forEach(function (project) {
  project.guide = window.PVL_SOURCE_GUIDES_EN[project.id];
});
