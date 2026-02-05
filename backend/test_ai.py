from ultralytics import YOLO
import cv2

# 1. I-load ang pre-trained model (YOLOv8 Nano - pinakamabilis)
model = YOLO('yolov8n.pt') 

# 2. Patakbuhin ang AI sa isang image (Palitan ang 'basura.jpg' ng pangalan ng picture mo)
results = model('basura.jpg')

# 3. I-display ang resulta
for result in results:
    boxes = result.boxes
    for box in boxes:
        # Kunin ang pangalan ng object na nakita (hal. "bottle", "cup")
        class_id = int(box.cls[0])
        label = model.names[class_id]
        conf = round(float(box.conf[0]), 2)
        
        print(f"Detected: {label} (Confidence: {conf})")

# I-save ang image na may "box" sa paligid ng basura
result.save(filename='result_with_box.jpg')