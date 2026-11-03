-- practice dump 2026-10-12T03:10:57.645Z
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;

CREATE DATABASE IF NOT EXISTS `practice` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `practice`;

DROP TABLE IF EXISTS `addresses`;
CREATE TABLE `addresses` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `userId` int(11) DEFAULT NULL,
  `name` varchar(50) NOT NULL,
  `phone` varchar(20) NOT NULL,
  `province` varchar(50) NOT NULL,
  `city` varchar(50) NOT NULL,
  `district` varchar(50) NOT NULL,
  `detail` varchar(255) NOT NULL,
  `isDefault` tinyint(4) NOT NULL DEFAULT '0',
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4;

INSERT INTO `addresses` (`id`,`userId`,`name`,`phone`,`province`,`city`,`district`,`detail`,`isDefault`,`createdAt`,`updatedAt`) VALUES
(2,1,'陈善浩','15888283664','浙江省','嘉兴市','秀洲区','大德路999号',1,'2026-09-20 18:06:00','2026-09-21 19:11:57'),
(3,1,'陈善浩','15888283664','浙江省','温州市','苍南县','灵溪镇',0,'2026-09-20 18:19:22','2026-09-20 22:49:45'),
(4,37,'csh','15888283665','zj','wz','cn','llx',1,'2026-09-21 16:46:17','2026-09-21 16:46:17'),
(5,62,'?????','13800001111','???','???','???','???? 99 ?',0,'2026-10-10 07:38:11','2026-10-10 07:38:11'),
(6,64,'李四','13911112222','广东省','广州市','天河区','珠江新城甲级写字楼808',1,'2026-10-10 08:06:07','2026-10-10 08:06:07');

DROP TABLE IF EXISTS `after_sales`;
CREATE TABLE `after_sales` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `afterSaleNo` varchar(32) NOT NULL,
  `orderId` int(11) NOT NULL,
  `orderNo` varchar(50) NOT NULL,
  `productId` int(11) NOT NULL,
  `productName` varchar(200) NOT NULL,
  `specName` varchar(100) NOT NULL DEFAULT '',
  `merchantId` int(11) NOT NULL,
  `buyerId` int(11) NOT NULL,
  `buyerName` varchar(100) NOT NULL DEFAULT '',
  `type` varchar(20) NOT NULL DEFAULT 'refund',
  `reason` varchar(50) NOT NULL,
  `detail` text,
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `images` text,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `reply` varchar(500) DEFAULT NULL,
  `processedBy` int(11) DEFAULT NULL,
  `processedAt` datetime DEFAULT NULL,
  `messageId` int(11) DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_4ef5ccec47a7d33b49ea572a4e` (`afterSaleNo`),
  KEY `IDX_c4a5085a28912f424e3427c2d0` (`orderId`),
  KEY `IDX_5013a96786c031211295ceb0f4` (`merchantId`,`status`)
) ENGINE=InnoDB AUTO_INCREMENT=51 DEFAULT CHARSET=utf8mb4;

INSERT INTO `after_sales` (`id`,`afterSaleNo`,`orderId`,`orderNo`,`productId`,`productName`,`specName`,`merchantId`,`buyerId`,`buyerName`,`type`,`reason`,`detail`,`amount`,`images`,`status`,`reply`,`processedBy`,`processedAt`,`messageId`,`createdAt`,`updatedAt`) VALUES
(34,'AS20261004100000',318,'ORD20260930881266',97,'星曜·全能本 Pro 16','星河银 32G+2T',32,37,'解初雪','refund','不想要了','拍重了，麻烦帮忙退一下，谢谢。','58194.00','["/uploads/1787201052918-585316346.png"]','pending',NULL,NULL,NULL,NULL,'2026-10-04 08:56:49','2026-10-04 08:56:49'),
(35,'AS20261003100001',317,'ORD20260930066892',97,'星曜·全能本 Pro 16','星河银 32G+2T',32,37,'解初雪','return','尺寸与描述不符','实物比详情页写的小一圈，要求退货退款。','9699.00',NULL,'pending',NULL,NULL,NULL,NULL,'2026-10-03 08:56:49','2026-10-03 08:56:49'),
(36,'AS20261003100002',316,'ORD20260930524517',97,'星曜·全能本 Pro 16','星河银 32G+2T',32,37,'解初雪','exchange','颜色发错','下单星河银，收到的是深空灰，申请换货。','0.00',NULL,'pending',NULL,NULL,NULL,NULL,'2026-10-03 08:56:49','2026-10-03 08:56:49'),
(37,'AS20261001100003',315,'ORD20260924695675',95,'宠物航空箱 外出便携托运','',32,37,'解初雪','return','商品有破损','开箱发现箱体裂纹，附了凭证图。','3582.00','["/uploads/1787201052918-585316346.png"]','completed','已同意退货，请按地址寄回，收到后安排退款。',32,'2026-10-04 09:34:39',NULL,'2026-10-01 08:56:49','2026-10-04 09:34:38'),
(38,'AS20260930100004',296,'ORD20260924326341',20,'5555','',32,37,'解初雪','exchange','配件缺失','缺少电源适配器，已同意补寄换新。','0.00',NULL,'completed','已安排仓库补发，请耐心等待。',32,'2026-10-04 09:34:35',NULL,'2026-09-30 08:56:49','2026-10-04 09:34:34'),
(39,'AS20260928100005',235,'ORD20260923518476',14,'y0000','',32,37,'解初雪','refund','重复下单','同一时间下了两单，这一单请取消。','121120.00',NULL,'completed','已同意退款，预计 1-3 个工作日到账。',32,'2026-09-28 09:56:49',NULL,'2026-09-28 08:56:49','2026-09-28 08:56:49'),
(40,'AS20260926100006',215,'ORD20260922865026',14,'y0000','',32,37,'解初雪','return','不喜欢','款式和预期差距较大，申请退货。','968960.00',NULL,'rejected','商品已拆封使用，影响二次销售，无法退货。',32,'2026-09-26 09:56:49',NULL,'2026-09-26 08:56:49','2026-09-26 08:56:49'),
(41,'AS20260924100007',214,'ORD20260922319542',14,'y0000','',32,37,'解初雪','refund','买家主动撤销','已与商家协商一致，撤销本单售后。','121120.00',NULL,'closed','买家已撤销申请。',32,'2026-09-24 09:56:49',NULL,'2026-09-24 08:56:49','2026-09-24 08:56:49'),
(42,'AS20260922100008',176,'ORD20260922544332',14,'y0000','',32,37,'解初雪','refund','七天无理由','在七天内，申请无理由退款。','121120.00',NULL,'completed','已退款。',32,'2026-09-22 09:56:49',NULL,'2026-09-22 08:56:49','2026-09-22 08:56:49'),
(43,'AS20261002100009',148,'ORD20260921938624',13,'R7000','',32,1,'123123','return','质量有问题','屏幕有亮点，申请退货退款。','9999999.00',NULL,'closed','已同意，请寄回检测。',32,'2026-10-04 09:34:28',NULL,'2026-10-02 08:56:49','2026-10-04 09:34:27'),
(44,'AS20261004026790',215,'ORD20260922865026',14,'y0000','',32,37,'解初雪','return','商品破损或有瑕疵','外包装完好，机身左上角有凹痕','968960.00','["http://127.0.0.1:3000/uploads/demo-1.jpg"]','rejected','凭证只能看到外箱，请补充机身凹痕的特写照片',32,'2026-10-04 09:10:13',61,'2026-10-04 09:10:12','2026-10-04 09:10:12'),
(45,'AS20261004561423',215,'ORD20260922865026',14,'y0000','',32,37,'解初雪','refund','质量问题无法使用','已补充机身凹痕特写，见凭证图','968960.00','["http://127.0.0.1:3000/uploads/demo-2.jpg","http://127.0.0.1:3000/uploads/demo-3.jpg"]','completed','已核实，同意退款',32,'2026-10-04 09:10:13',62,'2026-10-04 09:10:12','2026-10-04 09:10:12'),
(48,'AS20261004208521',322,'ORD20261004643386',96,'Y7000P 5060 ','1T+32G',32,37,'解初雪','return','质量问题无法使用',NULL,'10000.00',NULL,'completed',NULL,32,'2026-10-04 09:42:33',63,'2026-10-04 09:35:48','2026-10-04 09:42:33'),
(49,'AS20261010907090',148,'ORD20260921938624',13,'R7000','',32,1,'123123','refund','买家不想要了',NULL,'9999999.00',NULL,'pending',NULL,NULL,NULL,55,'2026-10-10 08:58:19','2026-10-10 08:58:19'),
(50,'AS20261012598480',335,'ORD20261012185391',103,'魅族22','音享套餐 · 白色',32,1,'123123','refund','买家不想要了',NULL,'5398.00',NULL,'pending',NULL,NULL,NULL,56,'2026-10-12 00:33:15','2026-10-12 00:33:15');

DROP TABLE IF EXISTS `carts`;
CREATE TABLE `carts` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `userId` int(11) NOT NULL,
  `productId` int(11) NOT NULL,
  `merchantId` int(11) NOT NULL,
  `productName` varchar(200) NOT NULL,
  `productNo` varchar(50) NOT NULL,
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `quantity` int(11) NOT NULL DEFAULT '1',
  `image` varchar(500) DEFAULT NULL,
  `stock` int(11) NOT NULL DEFAULT '0',
  `checked` tinyint(4) NOT NULL DEFAULT '0',
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `specName` varchar(100) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `home_settings`;
CREATE TABLE `home_settings` (
  `key` varchar(64) NOT NULL,
  `settings` json NOT NULL,
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO `home_settings` (`key`,`settings`,`updatedAt`) VALUES
('homepage','{"hot":{"enabled":true,"productIds":[103]},"new":{"days":7,"enabled":true,"productIds":[]},"sale":{"enabled":true,"endTime":"12:00","startTime":"10:00","productIds":[]},"carousel":[]}','2026-10-09 07:53:26');

DROP TABLE IF EXISTS `log_notes`;
CREATE TABLE `log_notes` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `group_key` varchar(64) NOT NULL DEFAULT 'notes',
  `name` varchar(80) NOT NULL,
  `description` text NOT NULL,
  `created_by` int(11) DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `merchant_applications`;
CREATE TABLE `merchant_applications` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `applicationNo` varchar(32) NOT NULL,
  `userId` int(11) NOT NULL,
  `username` varchar(100) NOT NULL DEFAULT '',
  `applicantName` varchar(100) NOT NULL DEFAULT '',
  `shopName` varchar(100) NOT NULL,
  `contactName` varchar(50) NOT NULL,
  `phone` varchar(20) NOT NULL,
  `category` varchar(50) NOT NULL,
  `intro` text,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `grantedCode` varchar(32) DEFAULT NULL,
  `codeUsedAt` datetime DEFAULT NULL,
  `codeUsedByUserId` int(11) DEFAULT NULL,
  `reviewRemark` varchar(500) DEFAULT NULL,
  `reviewedBy` int(11) DEFAULT NULL,
  `reviewedAt` datetime DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `realName` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_b11d4d793c77154db806df3241` (`applicationNo`),
  UNIQUE KEY `IDX_ac5997c98e495d5cb523724d63` (`grantedCode`),
  KEY `IDX_e2269e717e84fa7deeae7dc54a` (`userId`),
  KEY `IDX_f9b444dd14c28c317a317eddac` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4;

INSERT INTO `merchant_applications` (`id`,`applicationNo`,`userId`,`username`,`applicantName`,`shopName`,`contactName`,`phone`,`category`,`intro`,`status`,`grantedCode`,`codeUsedAt`,`codeUsedByUserId`,`reviewRemark`,`reviewedBy`,`reviewedAt`,`createdAt`,`updatedAt`,`realName`) VALUES
(5,'MA20261004281214',37,'12345we55555','解初雪','罗技旗舰店','陈善浩','15888283664','电脑办公','鼠标，键盘，耳机','approved','MK9BF4AG','2026-10-04 10:22:09',95,NULL,31,'2026-10-04 10:21:25','2026-10-04 10:20:43','2026-10-04 10:22:09',NULL),
(9,'MA20261004756935',1,'123123','123123','狼蛛旗舰店','测试01','15811111112','家居家具','测试','approved','RDDSG4W3','2026-10-04 11:18:31',110,NULL,31,'2026-10-04 11:17:45','2026-10-04 11:17:37','2026-10-04 11:18:31',NULL),
(10,'MA20261004149933',130,'rtt','rtt','1','1112','15821212121','电脑办公','1','approved','8654VRQY','2026-10-04 12:53:55',131,NULL,31,'2026-10-04 12:49:29','2026-10-04 12:49:24','2026-10-04 12:53:55',NULL);

DROP TABLE IF EXISTS `messages`;
CREATE TABLE `messages` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `userId` int(11) NOT NULL,
  `merchantId` int(11) NOT NULL,
  `senderRole` varchar(20) NOT NULL,
  `content` text NOT NULL,
  `isRead` tinyint(4) NOT NULL DEFAULT '0',
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `IDX_6c82762c9ee2eaaa6ba2cdea32` (`merchantId`,`userId`,`id`)
) ENGINE=InnoDB AUTO_INCREMENT=57 DEFAULT CHARSET=utf8mb4;

INSERT INTO `messages` (`id`,`userId`,`merchantId`,`senderRole`,`content`,`isRead`,`createdAt`) VALUES
(38,37,32,'user','你好，下单的这件外套还有加大码吗？',1,'2026-09-23 00:58:00'),
(39,37,32,'merchant','有的，L 码还有 3 件，明天下午就能发出。',1,'2026-09-23 00:58:00'),
(40,37,32,'user','那麻烦帮我换成 L 码，谢谢！',1,'2026-09-23 00:58:00'),
(41,1,32,'user','请问这个充电宝支持 65W 快充吗？',1,'2026-09-23 00:58:00'),
(42,37,32,'user','【链路测试】你好，请问这个商品还有货吗？(1790153937226)',1,'2026-09-23 00:58:58'),
(43,1,32,'merchant','没有',1,'2026-09-23 01:01:35'),
(44,37,54,'user','11',0,'2026-09-23 01:01:49'),
(45,37,32,'user','【链路测试】你好，请问这个商品还有货吗？(1790154130055)',1,'2026-09-23 01:02:10'),
(46,37,32,'merchant','收到，有货的，今天就安排发出～(1790154176615)',1,'2026-09-23 01:02:57'),
(47,37,32,'user','【链路测试】你好，请问这个商品还有货吗？(1790154201534)',1,'2026-09-23 01:03:22'),
(48,37,32,'merchant','收到，有货的，今天就安排发出～(1790154215130)',1,'2026-09-23 01:03:36'),
(49,37,32,'user','【探针】角标复核 (1790154253634)',1,'2026-09-23 01:04:13'),
(50,37,54,'user','12',0,'2026-09-23 01:21:22'),
(51,37,32,'user','124',1,'2026-09-23 01:21:32'),
(52,37,32,'merchant','24242',1,'2026-09-23 01:21:38'),
(53,37,1,'user','55',0,'2026-09-23 01:27:39'),
(55,1,32,'user','【售后申请】\n订单号：ORD20260921938624\n商品：R7000 × 1\n售后类型：仅退款\n售后原因：买家不想要了\n申请时间：2026-10-10 16:58',1,'2026-10-10 08:58:19'),
(56,1,32,'user','【售后申请】\n订单号：ORD20261012185391\n商品：魅族22（音享套餐 · 白色） × 1\n售后类型：仅退款\n售后原因：买家不想要了\n申请时间：2026-10-12 08:33',1,'2026-10-12 00:33:15');

DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `orderNo` varchar(50) NOT NULL,
  `userId` int(11) NOT NULL,
  `merchantId` int(11) NOT NULL,
  `productId` int(11) NOT NULL,
  `productName` varchar(200) NOT NULL,
  `productNo` varchar(50) NOT NULL,
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `quantity` int(11) NOT NULL DEFAULT '1',
  `totalAmount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `status` varchar(20) NOT NULL DEFAULT '待付款',
  `paymentMethod` varchar(20) DEFAULT NULL,
  `paymentNo` varchar(100) DEFAULT NULL,
  `addressId` int(11) DEFAULT NULL,
  `remark` text,
  `processedBy` int(11) DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `specName` varchar(100) NOT NULL DEFAULT '',
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_9e116d4adfd60229dc662a81b0` (`orderNo`)
) ENGINE=InnoDB AUTO_INCREMENT=339 DEFAULT CHARSET=utf8mb4;

INSERT INTO `orders` (`id`,`orderNo`,`userId`,`merchantId`,`productId`,`productName`,`productNo`,`price`,`quantity`,`totalAmount`,`status`,`paymentMethod`,`paymentNo`,`addressId`,`remark`,`processedBy`,`createdAt`,`updatedAt`,`specName`) VALUES
(108,'ORD20260921127778',1,3,1,'Y7000P','sck-01','9999.00',1,'9999.00','已完成','wechat','PAY1789974845509',2,'收货：陈善浩 15888283664 浙江省嘉兴市南湖区大德路999号',NULL,'2026-09-20 23:14:02','2026-09-20 23:18:00',''),
(109,'ORD20260921952999',1,3,7,'MEIZU21','SCK-02','2999.00',1,'2999.00','已完成','alipay','PAY1789975035114',3,'收货：陈善浩 15888283664 浙江省温州市苍南县灵溪镇',NULL,'2026-09-20 23:17:12','2026-09-20 23:17:59',''),
(129,'ORD20260921015890',1,3,7,'MEIZU21','SCK-02','2999.00',4,'11996.00','已完成','alipay','PAY1789976860286',2,'收货：陈善浩 15888283664 浙江省嘉兴市南湖区大德路999号',NULL,'2026-09-20 23:47:37','2026-09-20 23:48:43',''),
(148,'ORD20260921938624',1,32,13,'R7000','sck-03','9999999.00',1,'9999999.00','已完成','wechat','PAY1789980603865',2,'收货：陈善浩 15888283664 浙江省嘉兴市南湖区大德路999号',NULL,'2026-09-21 00:50:02','2026-09-21 21:51:44',''),
(149,'ORD20260922694005',37,3,7,'MEIZU21','SCK-02','2999.00',7,'20993.00','已完成','alipay','PAY1790037986028',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-21 16:46:21','2026-09-21 21:51:45',''),
(176,'ORD20260922544332',37,32,14,'y0000','SP202609211658302311','121120.00',1,'121120.00','已完成','wechat','PAY1790043314774',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-21 18:15:12','2026-09-21 19:18:23',''),
(214,'ORD20260922319542',37,32,14,'y0000','SP202609211658302311','121120.00',1,'121120.00','待收货','card','PAY1790056401434',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-21 21:53:19','2026-09-21 22:02:11',''),
(215,'ORD20260922865026',37,32,14,'y0000','SP202609211658302311','121120.00',8,'968960.00','待收货','wechat','PAY1790057394903',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-21 22:09:53','2026-09-29 16:50:31',''),
(234,'ORD20260923259819',37,54,36,'12','SP202609221337385367','220.00',1,'220.00','已取消',NULL,NULL,4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-23 00:47:43','2026-09-23 00:47:47',''),
(235,'ORD20260923518476',37,32,14,'y0000','SP202609211658302311','121120.00',1,'121120.00','已取消',NULL,NULL,4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-23 00:57:33','2026-10-09 01:59:03',''),
(296,'ORD20260924326341',37,32,20,'5555','SP202609221017251952','55550.00',2,'111100.00','待收货','wechat','PAY1790234106721',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-23 23:15:05','2026-09-29 16:50:29',''),
(315,'ORD20260924695675',37,32,95,'宠物航空箱 外出便携托运','MZ20260924050','199.00',18,'3582.00','待收货','wechat','PAY1790236436601',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-23 23:53:55','2026-09-29 16:50:26',''),
(316,'ORD20260930524517',37,32,97,'星曜·全能本 Pro 16','SP202609301200340501','9699.00',6,'58194.00','待收货','card','PAY1790756518634',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-30 00:21:53','2026-10-08 08:55:18','星河银 32G+2T'),
(317,'ORD20260930066892',37,32,97,'星曜·全能本 Pro 16','SP202609301200340501','9699.00',1,'9699.00','待收货','wechat','PAY1790756533929',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-30 00:22:11','2026-10-08 08:55:16','星河银 32G+2T'),
(318,'ORD20260930881266',37,32,97,'星曜·全能本 Pro 16','SP202609301200340501','9699.00',6,'58194.00','待收货','wechat','PAY1790756556895',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-09-30 00:22:32','2026-10-02 23:02:46','星河银 32G+2T'),
(319,'ORD20261009132561',37,32,97,'星曜·全能本 Pro 16','SP202609301200340501','6999.00',1,'6999.00','待收货','alipay','PAY1791510939821',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-10-09 01:55:37','2026-10-09 02:21:14','云暮白 16G+512G'),
(320,'ORD20261009953116',37,32,96,'Y7000P 5060 ','SP202609291357550302','10000.00',1,'10000.00','已取消',NULL,NULL,4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-10-09 01:59:01','2026-10-09 01:59:34','1T+32G'),
(321,'ORD20261009837111',37,32,96,'Y7000P 5060 ','SP202609291357550302','10000.00',1,'10000.00','待收货','wechat','PAY1791511195723',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-10-09 01:59:42','2026-10-09 02:21:13','1T+32G'),
(322,'ORD20261009545310',37,32,96,'Y7000P 5060 ','SP202609291357550302','10000.00',1,'10000.00','待收货','wechat','PAY1791511202145',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-10-09 01:59:52','2026-10-09 02:21:09','1T+32G'),
(323,'ORD20261009182436',37,32,103,'魅族22','SP202610091014300139','4999.00',1,'4999.00','待收货','alipay','PAY1791512367176',4,'收货：csh 15888283665 zjwzcnllx',NULL,'2026-10-09 02:19:24','2026-10-09 02:21:07','白色'),
(324,'ORD20261010212453',62,32,103,'??22','MZ22','3999.00',1,'3999.00','待付款','wechat',NULL,5,'??:?? | ??:????? 13800001111 ????????????? 99 ?',NULL,'2026-10-10 07:38:11','2026-10-10 07:38:11','??'),
(325,'ORD20261010875040',62,32,97,'??�??? Pro 16','XY16','6999.00',1,'6999.00','待付款','alipay',NULL,NULL,'??:???? | ????:??? ????????? 1 ?',NULL,'2026-10-10 07:38:11','2026-10-10 07:38:11','32GB+1TB'),
(326,'ORD20261010834499',62,32,103,'??22','103','3999.00',1,'3999.00','待付款','wechat',NULL,5,NULL,NULL,'2026-10-10 07:43:02','2026-10-10 07:43:02','??'),
(327,'ORD20261010317674',63,32,103,'魅族22','SP202610091014300139','3999.00',1,'3999.00','待付款','wechat',NULL,NULL,'配送：快递 | 收货：张三 13812345678 广东省深圳市南山区科技园路1号',NULL,'2026-10-10 07:56:02','2026-10-10 07:56:02','黑色'),
(328,'ORD20261010001855',64,32,103,'魅族22','SP202610091014300139','3999.00',1,'3999.00','待发货','alipay',NULL,6,'配送：快递 | 收货：李四 13911112222 广东省广州市天河区珠江新城甲级写字楼808',NULL,'2026-10-10 08:06:07','2026-10-10 08:36:49','黑色'),
(329,'ORD20261010403280',64,32,103,'魅族22','SP202610091014300139','3999.00',1,'3999.00','待付款','alipay',NULL,NULL,'配送：门店自取 | 自取门店：1234567890 广州市天河区某门店',NULL,'2026-10-10 08:06:07','2026-10-10 08:06:07','黑色'),
(330,'ORD20261010588953',1,32,103,'魅族22','SP202610091014300139','4999.00',1,'4999.00','已取消','alipay',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-10 08:11:11','2026-10-10 08:58:17','音享套餐 · 白色'),
(331,'ORD20261010870993',1,32,103,'魅族22','SP202610091014300139','4999.00',1,'4999.00','已取消','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-10 08:11:22','2026-10-10 08:58:15','音享套餐 · 白色'),
(332,'ORD20261010272176',1,32,97,'星曜·全能本 Pro 16','SP202609301200340501','7699.00',1,'7699.00','已取消','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-10 08:31:50','2026-10-10 08:58:13','办公套装 · 星河银 16G+1T'),
(333,'ORD20261010916593',1,32,97,'星曜·全能本 Pro 16','SP202609301200340501','7599.00',1,'7599.00','已取消','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-10 08:44:23','2026-10-10 08:58:10','办公套装 · 云暮白 16G+1T'),
(334,'ORD20261010194024',1,32,97,'星曜·全能本 Pro 16','SP202609301200340501','7599.00',1,'7599.00','待发货','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-10 09:16:05','2026-10-10 09:20:54','办公套装 · 云暮白 16G+1T'),
(335,'ORD20261012185391',1,32,103,'魅族22','SP202610091014300139','5398.00',1,'5398.00','待发货','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-12 00:32:45','2026-10-12 00:32:47','音享套餐 · 白色'),
(337,'ORD20261012253851',1,32,97,'星曜·全能本 Pro 16','SP202609301200340501','8157.00',1,'8157.00','待发货','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-12 00:43:23','2026-10-12 00:43:25','办公套装 · 云暮白 16G+512G'),
(338,'ORD20261012188158',1,32,103,'魅族22','SP202610091014300139','5398.00',1,'5398.00','待发货','wechat',NULL,2,'配送：快递 | 收货：陈善浩 15888283664 浙江省嘉兴市秀洲区大德路999号',NULL,'2026-10-12 02:40:16','2026-10-12 02:40:18','音享套餐 · 白色');

DROP TABLE IF EXISTS `product_reports`;
CREATE TABLE `product_reports` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `productId` int(11) NOT NULL,
  `productName` varchar(200) NOT NULL DEFAULT '',
  `productImage` varchar(500) DEFAULT NULL,
  `merchantId` int(11) DEFAULT NULL,
  `merchantName` varchar(100) NOT NULL DEFAULT '',
  `userId` int(11) NOT NULL,
  `username` varchar(100) NOT NULL DEFAULT '',
  `reporterName` varchar(100) NOT NULL DEFAULT '',
  `reason` varchar(50) NOT NULL,
  `detail` text,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `reviewRemark` varchar(500) DEFAULT NULL,
  `reviewedBy` int(11) DEFAULT NULL,
  `reviewedAt` datetime DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `IDX_5f76f68e7b084bbcd31f36df78` (`productId`),
  KEY `IDX_ba68f8ddad1f3dad81580feacd` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4;

INSERT INTO `product_reports` (`id`,`productId`,`productName`,`productImage`,`merchantId`,`merchantName`,`userId`,`username`,`reporterName`,`reason`,`detail`,`status`,`reviewRemark`,`reviewedBy`,`reviewedAt`,`createdAt`,`updatedAt`) VALUES
(1,86,'《人类简史》典藏版 精装','/uploads/2026/09/24/6b6a1f90789d2d639dc257cb26dbafed.png',32,'魅族旗舰店',37,'12345we55555','解初雪','虚假宣传/与描述不符',NULL,'approved',NULL,31,'2026-10-08 08:09:46','2026-10-08 08:09:21','2026-10-08 08:09:46'),
(2,52,'北欧实木伸缩餐桌 1.4米','/uploads/2026/09/24/51cfce8b4c0c9cfa1863d3068d938810a.png',32,'魅族旗舰店',55,'reporttestrt161033','reporttestrt161033','虚假宣传/与描述不符','商品与描述不符，收到货后实物差异很大','rejected','经核实商家属正常售卖，驳回举报',56,'2026-10-08 08:13:56','2026-10-08 08:12:20','2026-10-08 08:13:56'),
(3,52,'北欧实木伸缩餐桌 1.4米','/uploads/2026/09/24/51cfce8b4c0c9cfa1863d3068d938810a.png',32,'魅族旗舰店',55,'reporttestrt161033','reporttestrt161033','虚假宣传/与描述不符','商品与描述不符，收到货后实物差异很大','approved','核实确属违规，举报成立',56,'2026-10-08 08:15:55','2026-10-08 08:15:43','2026-10-08 08:15:54');

DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(200) NOT NULL,
  `merchantId` int(11) NOT NULL,
  `productId` varchar(50) NOT NULL,
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `description` text,
  `condition` varchar(20) NOT NULL DEFAULT 'new',
  `category` varchar(50) DEFAULT NULL,
  `categories` json DEFAULT NULL,
  `color` varchar(50) DEFAULT NULL COMMENT '商品颜色（商家后台添加商品时填写）',
  `stock` int(11) NOT NULL DEFAULT '0',
  `createdBy` int(11) DEFAULT NULL COMMENT '创建该商品的用户 id（店主或店员）',
  `image` varchar(500) DEFAULT NULL,
  `images` json DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `status` varchar(20) NOT NULL DEFAULT 'on' COMMENT '商品状态：on=上架, off=下架',
  `shelfAt` datetime(3) DEFAULT NULL COMMENT '上架时间：每次由下架变为上架时刷新，下架后保留最后一次上架时间',
  `specs` json DEFAULT NULL,
  `bundles` json DEFAULT NULL,
  `descriptionImages` json DEFAULT NULL,
  `delistedByBan` tinyint(4) NOT NULL DEFAULT '0' COMMENT '是否因商家被封禁而被系统下架（解封时据此恢复上架）',
  `margin` decimal(5,2) NOT NULL DEFAULT '0.00',
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_7b3b507508cd0f86a5b2e92345` (`productId`)
) ENGINE=InnoDB AUTO_INCREMENT=104 DEFAULT CHARSET=utf8mb4;

INSERT INTO `products` (`id`,`name`,`merchantId`,`productId`,`price`,`description`,`condition`,`category`,`categories`,`stock`,`createdBy`,`image`,`images`,`createdAt`,`updatedAt`,`status`,`shelfAt`,`specs`,`bundles`,`descriptionImages`,`delistedByBan`,`margin`) VALUES
(14,'y0000',32,'SP202609211658302311','121120.00','','new','服饰配饰','["服饰配饰"]',10,NULL,'/uploads/2026/09/21/8901dab5c5248b6323b9110ff74b7873a.png',NULL,'2026-09-21 00:58:46','2026-10-09 01:59:03','on','2026-09-21 22:39:00',NULL,NULL,NULL,0,'0.00'),
(20,'5555',32,'SP202609221017251952','55550.00','','used','电脑办公','["电脑办公"]',2,NULL,'/uploads/2026/09/22/e8c2d0a8e867f2ac310a30b1067c35650f.png','[]','2026-09-21 18:17:37','2026-09-29 21:29:44','on','2026-09-29 21:29:44',NULL,NULL,NULL,0,'0.00'),
(21,'33',32,'SP202609221017528679','4.22','','new','电脑办公','["电脑办公"]',100,NULL,'/uploads/2026/09/22/36e933b6f610e89860ccfee58dcb19422.png','["/uploads/2026/09/24/4cecb0618e7104d84ae3e331579b42f52.jpg","/uploads/2026/09/24/5be957f7fcd29299fa4dfeb23e9d5234.png","/uploads/2026/09/24/f2c6443f5dbbbc5242d1d58924d2c76e.png","/uploads/2026/09/24/b228ee91690aea573210261895e603910e.png","/uploads/2026/09/24/63fdd9a51b1a1096a4bc59bff5a5d29ac.png"]','2026-09-21 18:17:59','2026-09-23 23:49:34','on','2026-09-21 22:23:34',NULL,NULL,NULL,0,'0.00'),
(36,'12',54,'SP202609221337385367','220.00','','used','电脑办公','["电脑办公"]',220,NULL,'/uploads/2026/09/22/e29c5b1a6e2b289eee6a7d9cd4e87962.png',NULL,'2026-09-21 21:37:50','2026-09-23 23:49:34','on','2026-09-21 21:37:51',NULL,NULL,NULL,0,'0.00'),
(46,'联想 ThinkPad X1 Carbon 14英寸轻薄本',32,'MZ20260924001','12999.00','第 12 代酷睿 i7 / 32G 内存 / 1T 固态，碳纤维机身仅 1.12kg，商务办公长续航之选。','new','电脑办公','["电脑办公","手机数码"]',35,NULL,'/uploads/2026/09/24/c15d42676e2ee04ec87107c77721447b8.png',NULL,'2026-09-23 23:17:55','2026-09-29 16:55:03','on','2026-09-23 23:17:55',NULL,'[{"name":"联想办公搭配套餐","items":[{"image":"/uploads/2026/09/21/8901dab5c5248b6323b9110ff74b7873a.png","price":121120,"stock":9,"quantity":1,"productId":14,"productNo":"SP202609211658302311","merchantId":32,"productName":"y0000"},{"image":"/uploads/2026/09/22/e8c2d0a8e867f2ac310a30b1067c35650f.png","price":55550,"stock":2,"quantity":1,"productId":20,"productNo":"SP202609221017251952","merchantId":32,"productName":"5555"},{"image":"/uploads/2026/09/22/36e933b6f610e89860ccfee58dcb19422.png","price":4.22,"stock":100,"quantity":1,"productId":21,"productNo":"SP202609221017528679","merchantId":32,"productName":"33"}],"price":1780}]',NULL,0,'0.00'),
(47,'戴尔 UltraSharp 27英寸 4K 显示器',32,'MZ20260924002','2499.00','IPS 面板 4K 分辨率，出厂校色 ΔE<2，覆盖 99% sRGB，支持 90W Type-C 反向供电。','new','电脑办公','["电脑办公","手机数码"]',60,NULL,'/uploads/2026/09/24/795944fb4a1a8ca9195e3335390fed3c.png',NULL,'2026-09-23 23:18:12','2026-09-23 23:49:34','on','2026-09-23 23:18:12',NULL,NULL,NULL,0,'0.00'),
(48,'罗技 MX Master 3S 无线鼠标',32,'MZ20260924003','699.00','8000DPI 传感器，静音微动，电磁滚轮一秒千行，可跨三台设备自由切换。','new','电脑办公','["电脑办公","手机数码"]',120,NULL,'/uploads/2026/09/24/9bb65dcf3792a977986ac5a82de7c67c.png',NULL,'2026-09-23 23:18:12','2026-09-23 23:49:34','on','2026-09-23 23:18:12',NULL,NULL,NULL,0,'0.00'),
(49,'樱桃 MX Board 机械键盘 108键',32,'MZ20260924004','459.00','原厂 MX 轴体，全键无冲，PBT 二色成型键帽，办公敲击手感扎实。','new','电脑办公','["电脑办公","手机数码"]',88,NULL,'/uploads/2026/09/24/92b74d97424bdf3365514baebe288813.png',NULL,'2026-09-23 23:18:12','2026-09-23 23:49:34','on','2026-09-23 23:18:12',NULL,NULL,NULL,0,'0.00'),
(50,'惠普 LaserJet Pro 激光打印机',32,'MZ20260924005','1399.00','黑白激光一体机，自动双面打印，支持无线直连与手机远程打印。','new','电脑办公','["电脑办公","图书运动"]',25,NULL,'/uploads/2026/09/24/a61ed71df236638ad109e7c0108c59dee8.png',NULL,'2026-09-23 23:18:12','2026-09-23 23:49:34','on','2026-09-23 23:18:12',NULL,NULL,NULL,0,'0.00'),
(51,'得力 学生办公文具套装 36件',32,'MZ20260924006','89.00','含中性笔、笔记本、文件夹、订书机等 36 件常用文具，开学季与办公通用。','new','电脑办公','["电脑办公","图书运动"]',300,NULL,'/uploads/2026/09/24/3973522164710b95cd8ba84bdcf5eefc.png',NULL,'2026-09-23 23:18:12','2026-09-23 23:49:34','on','2026-09-23 23:18:12',NULL,NULL,NULL,0,'0.00'),
(52,'北欧实木伸缩餐桌 1.4米',32,'MZ20260924007','1899.00','白蜡木实木框架，可伸缩至 1.8 米，四人日常六人聚餐都能坐得下。','new','家居家具','["家居家具","食品酒水"]',20,NULL,'/uploads/2026/09/24/51cfce8b4c0c9cfa1863d3068d938810a.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(53,'芝华仕 头等舱真皮沙发 三人位',32,'MZ20260924008','5699.00','进口头层牛皮，电动可躺功能位，独立袋装弹簧不易塌陷。','new','家居家具','["家居家具"]',12,NULL,'/uploads/2026/09/24/ca51037546df601228f101051b0b6e10a124.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(54,'泰国天然乳胶床垫 1.8米',32,'MZ20260924009','3499.00','93% 天然乳胶含量，七区独立支撑，透气孔设计久睡不闷。','new','家居家具','["家居家具"]',18,NULL,'/uploads/2026/09/24/eb222b426d52a4912b56cc6c101148688.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(55,'苏泊尔 不粘炒锅 32cm',32,'MZ20260924010','269.00','蜂窝晶纹不粘涂层，无油烟导热快，电磁炉明火通用。','new','家居家具','["家居家具","食品酒水"]',150,NULL,'/uploads/2026/09/24/389103014d8108f202f834dc8871ae27ea.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(56,'全棉水洗四件套 1.8米床',32,'MZ20260924011','459.00','60 支长绒棉，活性印染不掉色，水洗工艺越洗越柔软。','new','家居家具','["家居家具","服饰配饰"]',80,NULL,'/uploads/2026/09/24/f3fc4cbfa983b35a217c52c986e579e7.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(57,'简约落地阅读灯 三档调光',32,'MZ20260924012','399.00','国AA 级照度，三档色温无极调光，护眼不频闪，适合沙发阅读角。','new','家居家具','["家居家具","图书运动"]',45,NULL,'/uploads/2026/09/24/c36abca6b120e3a7544dcc428893b637.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(58,'华为 Mate 60 Pro 12GB+512GB',32,'MZ20260924013','6999.00','卫星通话加持，昆仑玻璃二代，超可靠玄武架构，长焦微距一机搞定。','new','手机数码','["手机数码","电脑办公"]',40,NULL,'/uploads/2026/09/24/eeef8b03ba1fad33ce9f910d119c7fb4a.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(59,'苹果 Watch Series 9 智能手表',32,'MZ20260924014','2999.00','S9 SiP 芯片，双指互点隔空操作，全天候血氧与心率监测。','new','手机数码','["手机数码","图书运动"]',48,NULL,'/uploads/2026/09/24/0d5466102521feaa1f23e152e1ac6782a.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(60,'索尼 WH-1000XM5 头戴降噪耳机',32,'MZ20260924015','2399.00','八麦克风降噪系统，30 小时续航，多设备无缝切换，通勤利器。','new','手机数码','["手机数码","电脑办公"]',30,NULL,'/uploads/2026/09/24/d4ce4cd8760f3f2d96dfc7b7d15c89f4.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(61,'大疆 Osmo Action 4 运动相机',32,'MZ20260924016','2299.00','1/1.3 英寸传感器，裸机 18 米防水，超强防抖适合骑行与潜水。','new','手机数码','["手机数码","图书运动"]',22,NULL,'/uploads/2026/09/24/39b1d5aa10f23ac4489999e03db5a47b7.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(62,'小米 20000mAh 移动电源 快充版',32,'MZ20260924017','129.00','50W 双向快充，三口输出，可为手机笔记本同时补电。','new','手机数码','["手机数码","电脑办公"]',260,NULL,'/uploads/2026/09/24/15d7b764e5cbfa68423b4618dc571ea4.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(63,'罗技 C920 Pro 高清直播摄像头',32,'MZ20260924018','499.00','1080P 全高清，自动对焦与光线校正，网课直播会议通用。','new','手机数码','["手机数码","电脑办公"]',70,NULL,'/uploads/2026/09/24/7f6e10426dd2896f5cb21e2fd96d176de.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(64,'智利车厘子 3J级 2.5kg 礼盒',32,'MZ20260924019','329.00','空运直采 3J 大果，果径 30-32mm，脆甜多汁冷链到家。','new','食品酒水','["食品酒水","家居家具"]',90,NULL,'/uploads/2026/09/24/8e2141f7783a93cb0bf3418d75ea836e.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(65,'五常稻花香大米 10kg',32,'MZ20260924020','109.00','黑龙江五常核心产区，当季新米，粒粒饱满饭香浓郁。','new','食品酒水','["食品酒水","家居家具"]',200,NULL,'/uploads/2026/09/24/f952041013cac5108abe3c4104319154b76.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(66,'阿拉比卡精品咖啡豆 500g',32,'MZ20260924021','129.00','中深烘焙，坚果与黑巧风味，下单后现烘现发保证新鲜。','new','食品酒水','["食品酒水","家居家具"]',140,NULL,'/uploads/2026/09/24/25920bd8108bf9054f19e35fdd1d1978.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(67,'澳洲和牛 M9 眼肉牛排 1kg',32,'MZ20260924022','398.00','M9 级雪花纹理，0-4℃ 冰鲜发货，四片独立真空包装。','new','食品酒水','["食品酒水","家居家具"]',60,NULL,'/uploads/2026/09/24/19e6c114779b2c4d8c719806aa2d9183.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(68,'明前特级龙井茶 250g',32,'MZ20260924023','688.00','西湖产区明前一芽一叶，手工辉锅，豆香清雅回甘持久。','new','食品酒水','["食品酒水","家居家具"]',35,NULL,'/uploads/2026/09/24/7d86eb04ddd42a3339d75045f737d087.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(69,'法国波尔多干红葡萄酒 750ml×2',32,'MZ20260924024','499.00','波尔多 AOC 级，赤霞珠与梅洛混酿，醒酒半小时口感更圆润。','new','食品酒水','["食品酒水","家居家具"]',50,NULL,'/uploads/2026/09/24/710b6ed101ba746a1d738cafbc9c6285ec.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(70,'鹅绒中长款羽绒服 90白鸭绒',32,'MZ20260924025','1299.00','90% 白鸭绒充绒 180g，防风防泼水面料，零下二十度也扛得住。','new','服饰配饰','["服饰配饰"]',55,NULL,'/uploads/2026/09/24/e94418d90826e968adcd607310cc2d17f.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(71,'100%桑蚕丝真丝连衣裙',32,'MZ20260924026','899.00','16 姆米重磅桑蚕丝，垂坠有光泽，可拆卸腰带修饰腰线。','new','服饰配饰','["服饰配饰"]',40,NULL,'/uploads/2026/09/24/4e8bd9a1d2107ed6cefb91a54010043e90.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(72,'头层牛皮通勤单肩包',32,'MZ20260924027','759.00','意大利头层牛皮，可放 14 英寸笔记本，通勤与出差两用。','new','服饰配饰','["服饰配饰"]',65,NULL,'/uploads/2026/09/24/1f799943114c10a0103460d569b88810ad9.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(73,'纯羊毛针织开衫',32,'MZ20260924028','459.00','100% 澳洲美利奴羊毛，细腻不扎肤，秋冬叠穿百搭。','new','服饰配饰','["服饰配饰"]',95,NULL,'/uploads/2026/09/24/3c517074bcfbd8cb9d44a217111f187e.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(74,'日系轻量运动跑鞋',32,'MZ20260924029','499.00','单只仅 218g，回弹中底配透气网面，日常慢跑久走不累。','new','服饰配饰','["服饰配饰","图书运动"]',110,NULL,'/uploads/2026/09/24/05cc9f10a4fc451571c81583910a58276e.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(75,'偏光防紫外线太阳镜',32,'MZ20260924030','259.00','TAC 偏光镜片 UV400 全波段防护，轻量 TR90 镜架不压鼻。','new','服饰配饰','["服饰配饰","图书运动"]',150,NULL,'/uploads/2026/09/24/1ddf15f3d388c103f4b66cce692427b3a.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(76,'爱他美 卓萃幼儿配方奶粉 3段 800g',32,'MZ20260924031','328.00','荷兰原装进口，天然乳脂配方，3 段适合 12-36 月龄幼儿。','new','母婴玩具','["母婴玩具","食品酒水"]',120,NULL,'/uploads/2026/09/24/f6e01a05d105ee2610b8b513b9519cd8fb.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(77,'婴儿纯棉连体哈衣 3件装',32,'MZ20260924032','159.00','A 类婴幼儿标准纯棉，斜襟开扣好穿脱，无骨缝制不磨皮肤。','new','母婴玩具','["母婴玩具","服饰配饰"]',180,NULL,'/uploads/2026/09/24/d1d6a1b4d27bd03cc6cdc010cadf75d63.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(78,'儿童益智积木 大颗粒 120粒',32,'MZ20260924033','189.00','食品级 ABS 材质圆角处理，120 粒大颗粒，锻炼动手与空间思维。','new','母婴玩具','["母婴玩具","图书运动"]',140,NULL,'/uploads/2026/09/24/3896073649ceb9d532e1fbe275979919.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(79,'宝宝多功能学步车',32,'MZ20260924034','399.00','四档高度调节，静音万向轮，可折叠收纳不占地。','new','母婴玩具','["母婴玩具"]',45,NULL,'/uploads/2026/09/24/533a6bacc1392710491a104694eca5cf10f.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(80,'毛绒安抚玩偶兔 40cm',32,'MZ20260924035','129.00','短绒面料可水洗，填充物通过安全检测，陪睡安抚好伙伴。','new','母婴玩具','["母婴玩具"]',160,NULL,'/uploads/2026/09/24/4d486816c9c6100a4e88cb79263b104b101.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(81,'雅诗兰黛 小棕瓶精华 50ml',32,'MZ20260924036','1080.00','经典修护精华，夜间密集补水，改善细纹与暗沉。','new','美妆个护','["美妆个护"]',70,NULL,'/uploads/2026/09/24/10f4781e47f11d30e1a222379b11d33bb.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(82,'兰蔻 持妆粉底液 30ml',32,'MZ20260924037','460.00','轻透奶油肌妆感，持妆 24 小时不易脱，多色号可选。','new','美妆个护','["美妆个护"]',85,NULL,'/uploads/2026/09/24/dffd43f116bf5c9b19fb19fed3e4951f.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(83,'敷尔佳 医用冷敷贴面膜 5片',32,'MZ20260924038','128.00','械字号医用敷料，透明质酸钠成分，敏感肌晒后舒缓适用。','new','美妆个护','["美妆个护"]',220,NULL,'/uploads/2026/09/24/4d10882c817d001f85e7a58afb90a9b9c.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(84,'戴森 吹风机 Supersonic',32,'MZ20260924039','2990.00','智能温控每秒 40 次测温，快速干发不伤发，附五个造型风嘴。','new','美妆个护','["美妆个护","手机数码"]',38,NULL,'/uploads/2026/09/24/8c49122a47354105bf101b61058128e4bed.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(85,'多芬 氨基酸洗发水 750ml',32,'MZ20260924040','79.00','弱酸性氨基酸配方，控油蓬松，细软塌发质日常适用。','new','美妆个护','["美妆个护"]',240,NULL,'/uploads/2026/09/24/6b1e24c3a7a273d60eaa4b5ac9de87610.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(86,'《人类简史》典藏版 精装',32,'MZ20260924041','128.00','尤瓦尔·赫拉利代表作，精装典藏加赠时间线别册。','new','图书运动','["图书运动"]',100,NULL,'/uploads/2026/09/24/6b6a1f90789d2d639dc257cb26dbafed.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(87,'《活着》余华 精装版',32,'MZ20260924042','45.00','当代文学经典长篇，精装锁线装帧，耐翻不易散页。','new','图书运动','["图书运动"]',180,NULL,'/uploads/2026/09/24/24336b81810bfcf8a98d0ce295b3be7f1.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:18:13','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(88,'李宁 专业羽毛球拍 碳素',32,'MZ20260924043','399.00','全碳素超轻拍身，中杆弹性好，已穿线拉好到手即打。','new','图书运动','["图书运动","服饰配饰"]',75,NULL,'/uploads/2026/09/24/62bed2bb4336e2fd30e9f3fe53fe4fba.png','[]','2026-09-23 23:18:13','2026-09-24 01:08:48','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(89,'迪卡侬 户外露营帐篷 3-4人',32,'MZ20260924044','599.00','免搭快开结构，3000mm 防水涂层，家庭露营与自驾野餐适用。','new','图书运动','["图书运动","宠物户外"]',42,NULL,'/uploads/2026/09/24/f042fa51b3106e8f01cc5dee2f58c1e4a.png',NULL,'2026-09-23 23:18:13','2026-09-23 23:49:34','on','2026-09-23 23:18:13',NULL,NULL,NULL,0,'0.00'),
(90,'瑜伽垫 加厚防滑 TPE 8mm',32,'MZ20260924045','129.00','TPE 环保材质双面防滑纹，8mm 加厚护膝，附收纳背带。','new','图书运动','["图书运动","家居家具"]',130,NULL,'/uploads/2026/09/24/f2c970983fcd7adf648b4ad8b41786c5.png',NULL,'2026-09-23 23:18:13','2026-09-29 21:29:43','on','2026-09-29 21:29:43',NULL,NULL,NULL,0,'0.00'),
(91,'皇家 幼猫全价猫粮 2kg',32,'MZ20260924046','268.00','针对 4-12 月龄幼猫，高蛋白配方添加益生元呵护肠胃。','new','宠物户外','["宠物户外","食品酒水"]',110,NULL,'/uploads/2026/09/24/334e83c0f7d3f6f105a9d5c7349c1814.png',NULL,'2026-09-23 23:18:13','2026-09-29 21:29:41','on','2026-09-29 21:29:41',NULL,NULL,NULL,0,'0.00'),
(92,'麦富迪 成犬牛肉味狗粮 5kg',32,'MZ20260924047','229.00','鲜肉双拼冻干颗粒，适口性好，中小型成犬全价主粮。','new','宠物户外','["宠物户外","食品酒水"]',95,NULL,'/uploads/2026/09/24/e05c833655befd5fb245372dfe52c808.png',NULL,'2026-09-23 23:18:13','2026-09-29 21:29:40','on','2026-09-29 21:29:40',NULL,NULL,NULL,0,'0.00'),
(93,'宠物自动喂食器 4L',32,'MZ20260924048','299.00','4L 大容量，手机远程定时定量投喂，出差加班不担心。','new','宠物户外','["宠物户外"]',60,NULL,'/uploads/2026/09/24/9767f4b151b13db6c264b347f2ed4bff.png','[]','2026-09-23 23:18:13','2026-09-30 00:49:23','on','2026-09-30 00:49:23',NULL,NULL,NULL,0,'0.00'),
(94,'猫爬架 实木多层剑麻柱',32,'MZ20260924049','459.00','实木框架稳固不倒，剑麻抓柱耐抓，含吊床与跳台。','new','宠物户外','["宠物户外","家居家具"]',35,NULL,'/uploads/2026/09/24/e71edfceece6310568a64d2a557ce6612.png',NULL,'2026-09-23 23:18:13','2026-09-30 00:49:23','on','2026-09-30 00:49:23',NULL,NULL,NULL,0,'0.00'),
(95,'宠物航空箱 外出便携托运',32,'MZ20260924050','199.00','加厚 PP 材质四面通风，符合多数航司托运尺寸要求。','new','宠物户外','["宠物户外"]',67,NULL,'/uploads/2026/09/24/2a287672ac6d1c6b5fff2611e62b6f10c.png','[]','2026-09-23 23:18:13','2026-09-30 00:49:23','on','2026-09-30 00:49:23',NULL,'[]',NULL,0,'0.00'),
(96,'Y7000P 5060 ',32,'SP202609291357550302','7999.00','','used','电脑办公','["电脑办公"]',39,NULL,'/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg','["/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png","/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png","/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png"]','2026-09-28 21:59:53','2026-10-09 01:59:52','on','2026-09-30 00:49:23','[{"name":"1T+32G","image":"/uploads/2026/09/29/1d8a39ca0834e69cf66aa223b1e105548.png","price":10000,"stock":10},{"name":"1T+16G","image":"/uploads/2026/09/29/a08ac56dc0cd52b6e93f09749b2108780.png","price":8999,"stock":20},{"name":"2T+32G","price":12999,"stock":10}]','[{"name":"官方标配","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":7999,"stock":100,"quantity":1,"productId":96,"productNo":"SP202609291357550302","merchantId":32,"productName":"Y7000P 5060"}]},{"name":"套餐一","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":7999,"stock":100,"quantity":1,"productId":96,"productNo":"SP202609291357550302","merchantId":32,"productName":"Y7000P 5060"},{"image":"","price":199,"stock":0,"quantity":1,"productId":null,"productNo":"","merchantId":0,"productName":"键鼠"}]}]',NULL,0,'50.00'),
(97,'星曜·全能本 Pro 16',32,'SP202609301200340501','6999.00','星曜·全能本 Pro 16 —— 全能办公创作旗舰，一部到位。\n\n【2.8K 星云屏】16 英寸 2.8K 高清屏，高亮度高色准，修图、剪辑、追剧都通透。\n【酷睿 Ultra 9 + RTX 5060】全能性能组合，多任务并行不卡顿，创作渲染更高效。\n【10 种配置随心选】云暮白 / 曜石黑 / 星河银三种配色，16G~32G 内存 + 512G~2T 固态，按需搭配。\n\n搭配「组合套装」享套餐价：键鼠、显示器、摄像头一键配齐，开箱即用。','new','电脑办公','["电脑办公","笔记本"]',171,NULL,'/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg','["/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png","/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png","/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png"]','2026-09-29 21:40:17','2026-10-12 00:43:23','on','2026-09-30 00:49:23','[{"name":"云暮白 16G+512G","image":"/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png","price":6999,"stock":30},{"name":"云暮白 16G+1T","image":"/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png","price":7599,"stock":25},{"name":"云暮白 32G+1T","image":"/uploads/2026/09/29/7e65dc8699ebc5dcfd0342f4b1b8a5f7.png","price":8599,"stock":12},{"name":"曜石黑 16G+512G","image":"/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png","price":6999,"stock":28},{"name":"曜石黑 16G+1T","image":"/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png","price":7599,"stock":20},{"name":"曜石黑 32G+1T","image":"/uploads/2026/09/29/7d108ec8aa37773a31a3a7a1abcce772d.png","price":8599,"stock":10},{"name":"星河银 16G+512G","image":"/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png","price":7099,"stock":22},{"name":"星河银 16G+1T","image":"/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png","price":7699,"stock":18},{"name":"星河银 32G+1T","image":"/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png","price":8699,"stock":9},{"name":"星河银 32G+2T","image":"/uploads/2026/09/29/d9defa2ebba4de1ee10f578232a82c2d.png","price":9699,"stock":1}]','[{"name":"官方标配","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":6999,"stock":100,"quantity":1,"productId":97,"productNo":"SP202609301200340501","merchantId":32,"productName":"星曜·全能本 Pro 16"}]},{"name":"办公套装","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":6999,"stock":100,"quantity":1,"productId":97,"productNo":"SP202609301200340501","merchantId":32,"productName":"星曜·全能本 Pro 16"},{"image":"/uploads/2026/09/24/92b74d97424bdf3365514baebe288813.png","price":459,"stock":88,"quantity":1,"productId":49,"productNo":"MZ20260924004","merchantId":32,"productName":"樱桃 MX Board 机械键盘 108键"},{"image":"/uploads/2026/09/24/9bb65dcf3792a977986ac5a82de7c67c.png","price":699,"stock":120,"quantity":1,"productId":48,"productNo":"MZ20260924003","merchantId":32,"productName":"罗技 MX Master 3S 无线鼠标"}],"price":7899},{"name":"影音娱乐套装","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":6999,"stock":100,"quantity":1,"productId":97,"productNo":"SP202609301200340501","merchantId":32,"productName":"星曜·全能本 Pro 16"},{"image":"/uploads/2026/09/24/795944fb4a1a8ca9195e3335390fed3c.png","price":2499,"stock":60,"quantity":1,"productId":47,"productNo":"MZ20260924002","merchantId":32,"productName":"戴尔 UltraSharp 27英寸 4K 显示器"},{"image":"/uploads/2026/09/24/7f6e10426dd2896f5cb21e2fd96d176de.png","price":499,"stock":70,"quantity":1,"productId":63,"productNo":"MZ20260924018","merchantId":32,"productName":"罗技 C920 Pro 高清直播摄像头"}],"price":9499},{"name":"全能套装","items":[{"image":"/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg","price":6999,"stock":100,"quantity":1,"productId":97,"productNo":"SP202609301200340501","merchantId":32,"productName":"星曜·全能本 Pro 16"},{"image":"/uploads/2026/09/24/795944fb4a1a8ca9195e3335390fed3c.png","price":2499,"stock":60,"quantity":1,"productId":47,"productNo":"MZ20260924002","merchantId":32,"productName":"戴尔 UltraSharp 27英寸 4K 显示器"},{"image":"/uploads/2026/09/24/92b74d97424bdf3365514baebe288813.png","price":459,"stock":88,"quantity":1,"productId":49,"productNo":"MZ20260924004","merchantId":32,"productName":"樱桃 MX Board 机械键盘 108键"},{"image":"/uploads/2026/09/24/9bb65dcf3792a977986ac5a82de7c67c.png","price":699,"stock":120,"quantity":1,"productId":48,"productNo":"MZ20260924003","merchantId":32,"productName":"罗技 MX Master 3S 无线鼠标"},{"image":"/uploads/2026/09/24/7f6e10426dd2896f5cb21e2fd96d176de.png","price":499,"stock":70,"quantity":1,"productId":63,"productNo":"MZ20260924018","merchantId":32,"productName":"罗技 C920 Pro 高清直播摄像头"}],"price":10999}]','["/uploads/2026/10/03/d05c91372b16d6101eca79f02f28211c.jpg"]',0,'30.00'),
(103,'魅族22',32,'SP202610091014300139','3999.00','','new','手机数码','["手机数码","手机"]',592,59,'/uploads/2026/10/09/74ffe8f74984f3e10349f8de30b4ebe18.jpg','["/uploads/2026/10/09/82eef7956bfe7c6c2f8491da604559109.jpg","/uploads/2026/10/09/ac3fc90e6363f61788a0bf085450ae48.png"]','2026-10-09 02:18:02','2026-10-12 02:40:16','on','2026-10-09 02:18:02','[{"name":"黑色","image":"/uploads/2026/10/09/786ace5289e1c959bd4d10c9635bca1e6.jpg","price":3999,"stock":100},{"name":"白色","image":"/uploads/2026/10/09/88984a6b4f4a48a7a98cf127e180e716.jpg","price":4999,"stock":500}]','[{"name":"音享套餐","items":[{"image":"","price":399,"stock":0,"quantity":1,"productId":null,"productNo":"","merchantId":0,"productName":"魅蓝note10蓝牙耳机"}]},{"name":"闪充套餐","items":[{"image":"","price":499,"stock":0,"quantity":1,"productId":null,"productNo":"","merchantId":0,"productName":"100W闪充"}]},{"name":"官方标配","items":[{"image":"/uploads/2026/10/09/74ffe8f74984f3e10349f8de30b4ebe18.jpg","price":3999,"stock":600,"quantity":1,"productId":103,"productNo":"SP202610091014300139","merchantId":32,"productName":"魅族22"}]}]','["/uploads/2026/10/09/9472c78361c28853f558fba69b9475c5.jpg"]',0,'10.00');

DROP TABLE IF EXISTS `reviews`;
CREATE TABLE `reviews` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `productId` int(11) NOT NULL,
  `userId` int(11) NOT NULL,
  `merchantId` int(11) DEFAULT NULL,
  `orderId` int(11) DEFAULT NULL,
  `rating` int(11) NOT NULL DEFAULT '5',
  `content` text COLLATE utf8mb4_unicode_ci,
  `images` json DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=33 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `reviews` (`id`,`productId`,`userId`,`merchantId`,`orderId`,`rating`,`content`,`images`,`createdAt`,`updatedAt`) VALUES
(1,46,1,32,NULL,5,'办公神器，键盘手感好、屏幕清晰，续航一整天没问题，发货也快。',NULL,'2026-09-29 01:17:45','2026-09-29 01:17:45'),
(2,46,31,32,NULL,5,'回购了，比旧款轻薄不少，写代码很舒服，值得入手。','["/uploads/2026/09/24/c15d42676e2ee04ec87107c77721447b8.png"]','2026-09-29 01:17:45','2026-09-29 01:17:45'),
(3,46,37,32,NULL,4,'整体满意，就是价格略高，风扇偶尔会有点声音。',NULL,'2026-09-29 01:17:45','2026-09-29 01:17:45'),
(4,46,10,32,NULL,4,'显示细腻、重量轻便，出差带着合适。电池再耐用点就更好了。','["/uploads/2026/09/24/c15d42676e2ee04ec87107c77721447b8.png"]','2026-09-29 01:17:45','2026-09-29 01:17:45'),
(5,46,54,32,NULL,3,'还行吧，开机速度一般，性价比中规中矩。',NULL,'2026-09-29 01:17:45','2026-09-29 01:17:45'),
(6,96,1,32,NULL,5,'打游戏很流畅，5060 显卡开高画质无压力，散热也不错。',NULL,'2026-09-29 01:22:32','2026-09-29 01:22:32'),
(7,96,31,32,NULL,5,'性价比很高，做工扎实，屏幕素质好，推荐入手。','["/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg"]','2026-09-29 01:22:32','2026-09-29 01:22:32'),
(8,96,37,32,NULL,4,'性能足够，就是重量比想象中重一点，适配器也偏大。',NULL,'2026-09-29 01:22:32','2026-09-29 01:22:32'),
(9,96,10,32,NULL,4,'日常办公加游戏两不误，风扇满转时噪声可以接受。','["/uploads/2026/09/29/7364a8efe583cac410071b840161031010ca.jpg"]','2026-09-29 01:22:32','2026-09-29 01:22:32'),
(10,96,54,32,NULL,3,'噪音有点大，价格偏高，其他方面还行。',NULL,'2026-09-29 01:22:32','2026-09-29 01:22:32'),
(11,97,37,32,NULL,1,'112','["http://127.0.0.1:3000/uploads/1790752184722-572387672.jpg"]','2026-09-29 23:09:45','2026-09-30 00:06:08'),
(12,97,37,32,NULL,5,'2 12','["http://127.0.0.1:3000/uploads/1790752195007-941754348.jpg"]','2026-09-29 23:09:55','2026-09-30 00:06:08'),
(13,97,37,32,NULL,1,'1','[]','2026-09-29 23:53:47','2026-09-29 23:53:47'),
(14,97,37,32,NULL,1,'1','[]','2026-09-29 23:53:54','2026-09-29 23:53:54'),
(15,97,37,32,NULL,5,'2113123','[]','2026-09-30 00:14:46','2026-09-30 00:14:46'),
(16,97,37,32,NULL,5,'1231231','[]','2026-09-30 00:14:49','2026-09-30 00:14:49'),
(17,97,37,32,NULL,5,'1233123213','[]','2026-09-30 00:14:51','2026-09-30 00:14:51'),
(18,97,37,32,NULL,5,'1231231231','[]','2026-09-30 00:14:56','2026-09-30 00:14:56'),
(19,97,37,32,NULL,5,'12321323','[]','2026-09-30 00:14:58','2026-09-30 00:14:58'),
(20,97,37,32,NULL,5,'312313123','[]','2026-09-30 00:15:00','2026-09-30 00:15:00'),
(21,103,1,32,NULL,5,'手感轻薄，直屏无孔，像素和续航都不错，很满意。','[]','2026-10-07 06:11:07','2026-10-07 06:11:07'),
(22,103,31,32,NULL,4,'外观做工对得起价位，就是送的膜一般，整体好评。','[]','2026-10-01 06:11:07','2026-10-01 06:11:07'),
(23,103,37,32,NULL,5,'屏幕素质高，日常使用流畅，充电也快。','[]','2026-09-25 06:11:07','2026-09-25 06:11:07'),
(24,103,59,32,NULL,3,'整体还行，但信号偶尔偏弱，中评吧。','[]','2026-09-18 06:11:07','2026-09-18 06:11:07'),
(25,52,1,32,NULL,5,'实木质感好，伸缩设计实用，家里来客拉长刚刚好。','[]','2026-10-06 06:11:07','2026-10-06 06:11:07'),
(26,52,37,32,NULL,5,'做工扎实，桌面打磨光滑，配色大气，推荐。','[]','2026-09-29 06:11:07','2026-09-29 06:11:07'),
(27,52,59,32,NULL,4,'送到、安装都顺利，就是稍微有点重，两个人搬吃力。','[]','2026-09-22 06:11:07','2026-09-22 06:11:07'),
(28,52,31,32,NULL,5,'比图片还好看，原木色很温馨，性价比高。','[]','2026-09-15 06:11:07','2026-09-15 06:11:07'),
(29,53,1,32,NULL,4,'坐着很舒服，靠头可调，就是展开占地较大。','[]','2026-10-05 06:11:07','2026-10-05 06:11:07'),
(30,53,59,32,NULL,5,'皮质触感好，支撑到位，躺下真的像头等舱。','[]','2026-09-28 06:11:07','2026-09-28 06:11:07'),
(31,53,37,32,NULL,5,'售后响应快，送货到家包安装，体验不错。','[]','2026-09-21 06:11:07','2026-09-21 06:11:07'),
(32,53,31,32,NULL,4,'刚到货有点皮革味，放两天就散了，整体满意。','[]','2026-09-14 06:11:07','2026-09-14 06:11:07');

DROP TABLE IF EXISTS `unban_applications`;
CREATE TABLE `unban_applications` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `applicationNo` varchar(32) NOT NULL,
  `userId` int(11) NOT NULL,
  `username` varchar(100) NOT NULL DEFAULT '',
  `merchantName` varchar(100) NOT NULL DEFAULT '',
  `shopOwnerId` int(11) DEFAULT NULL,
  `phone` varchar(20) NOT NULL DEFAULT '',
  `banReason` varchar(500) DEFAULT NULL,
  `bannedAt` datetime DEFAULT NULL,
  `reason` text NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `reviewRemark` varchar(500) DEFAULT NULL,
  `reviewedBy` int(11) DEFAULT NULL,
  `reviewedAt` datetime DEFAULT NULL,
  `restoredCount` int(11) DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `submitCount` int(11) NOT NULL DEFAULT '1',
  `lastSubmittedAt` datetime DEFAULT NULL,
  `logs` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_57e072685bfb5eeb2e9e5ec90c` (`applicationNo`),
  KEY `IDX_a7a7351d6556946bcb99b8bb87` (`userId`),
  KEY `IDX_40edaea4f9ebe757a743e00cca` (`status`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4;

INSERT INTO `unban_applications` (`id`,`applicationNo`,`userId`,`username`,`merchantName`,`shopOwnerId`,`phone`,`banReason`,`bannedAt`,`reason`,`status`,`reviewRemark`,`reviewedBy`,`reviewedAt`,`restoredCount`,`createdAt`,`updatedAt`,`submitCount`,`lastSubmittedAt`,`logs`) VALUES
(9,'UB20261004574207',95,'1231233','罗技旗舰店',95,'15888283664','出售假冒或侵权商品','2026-10-04 11:05:40','已整改','rejected','展示整改材料',31,'2026-10-04 11:07:13',NULL,'2026-10-04 11:06:02','2026-10-04 11:07:12',1,NULL,NULL),
(10,'UB20261004263126',95,'1231233','罗技旗舰店',95,'15888283665','出售假冒或侵权商品','2026-10-04 11:05:40','2','approved',NULL,31,'2026-10-04 11:07:40',1,'2026-10-04 11:07:25','2026-10-04 11:07:39',1,NULL,NULL),
(14,'UB20261004634044',95,'1231233','罗技旗舰店',95,'15888283665','辱骂买家、服务态度恶劣','2026-10-04 12:05:29','1','approved',NULL,31,'2026-10-04 12:06:00',1,'2026-10-04 12:05:37','2026-10-04 12:06:00',2,'2026-10-04 12:05:56','[{"at":"2026-10-04T12:05:37.418Z","phone":"15888283665","action":"submit","reason":"1","actorId":95,"actorName":"1231233"},{"at":"2026-10-04T12:05:45.553Z","note":"商家可修改说明后重新提交（仍是本单，单号不变）","action":"reject","remark":"1","actorId":31,"actorName":"1234we4444"},{"at":"2026-10-04T12:05:56.163Z","note":"第 2 次提交（内容与上次一致）","phone":"15888283665","action":"resubmit","reason":"1","actorId":95,"actorName":"1231233"},{"at":"2026-10-04T12:06:00.259Z","action":"approve","actorId":31,"actorName":"1234we4444","restoredCount":1}]');

DROP TABLE IF EXISTS `uploads`;
CREATE TABLE `uploads` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `filename` varchar(255) NOT NULL,
  `originalName` varchar(255) NOT NULL,
  `mimetype` varchar(50) NOT NULL,
  `size` int(11) NOT NULL,
  `url` varchar(500) DEFAULT NULL,
  `path` varchar(500) DEFAULT NULL,
  `type` varchar(50) NOT NULL,
  `userId` int(11) DEFAULT NULL,
  `relatedId` int(11) DEFAULT NULL,
  `relatedType` varchar(50) DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=25 DEFAULT CHARSET=utf8mb4;

INSERT INTO `uploads` (`id`,`filename`,`originalName`,`mimetype`,`size`,`url`,`path`,`type`,`userId`,`relatedId`,`relatedType`,`createdAt`,`updatedAt`) VALUES
(8,'1789972557962-355860198.jpg','111.jpg','image/jpeg',154652,'http://127.0.0.1:3000/uploads/1789972557962-355860198.jpg','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789972557962-355860198.jpg','image',1,NULL,NULL,'2026-09-20 22:35:57','2026-09-20 22:35:57'),
(9,'1789972837721-50304918.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1789972837721-50304918.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789972837721-50304918.png','image',12,NULL,NULL,'2026-09-20 22:40:37','2026-09-20 22:40:37'),
(10,'1789973065332-343292832.png','avatar.png','image/png',13057,'http://127.0.0.1:3000/uploads/1789973065332-343292832.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789973065332-343292832.png','image',13,NULL,NULL,'2026-09-20 22:44:25','2026-09-20 22:44:25'),
(11,'1789974496015-653359712.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1789974496015-653359712.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789974496015-653359712.png','image',14,NULL,NULL,'2026-09-20 23:08:16','2026-09-20 23:08:16'),
(12,'1789975998768-725322935.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1789975998768-725322935.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789975998768-725322935.png','image',21,NULL,NULL,'2026-09-20 23:33:18','2026-09-20 23:33:18'),
(13,'1789977257251-838249031.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1789977257251-838249031.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1789977257251-838249031.png','image',29,NULL,NULL,'2026-09-20 23:54:17','2026-09-20 23:54:17'),
(14,'1790037899132-952097703.jpg','111.jpg','image/jpeg',154652,'http://127.0.0.1:3000/uploads/1790037899132-952097703.jpg','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790037899132-952097703.jpg','image',1,NULL,NULL,'2026-09-21 16:44:59','2026-09-21 16:44:59'),
(15,'1790038119793-545913313.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790038119793-545913313.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790038119793-545913313.png','image',41,NULL,NULL,'2026-09-21 16:48:39','2026-09-21 16:48:39'),
(16,'1790038412760-922687034.png','å±å¹æªå¾ 2025-10-28 170028.png','image/png',1731341,'http://127.0.0.1:3000/uploads/1790038412760-922687034.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790038412760-922687034.png','image',37,NULL,NULL,'2026-09-21 16:53:32','2026-09-21 16:53:32'),
(17,'1790058517394-136851387.jpg','111.jpg','image/jpeg',154652,'http://127.0.0.1:3000/uploads/1790058517394-136851387.jpg','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790058517394-136851387.jpg','image',37,NULL,NULL,'2026-09-21 22:28:37','2026-09-21 22:28:37'),
(18,'1790220267445-503577738.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790220267445-503577738.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790220267445-503577738.png','image',73,NULL,NULL,'2026-09-23 19:24:27','2026-09-23 19:24:27'),
(19,'1790234784520-387442573.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790234784520-387442573.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790234784520-387442573.png','image',77,NULL,NULL,'2026-09-23 23:26:24','2026-09-23 23:26:24'),
(20,'1790237478576-712660227.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790237478576-712660227.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790237478576-712660227.png','image',88,NULL,NULL,'2026-09-24 00:11:18','2026-09-24 00:11:18'),
(21,'1790240818041-833692030.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790240818041-833692030.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790240818041-833692030.png','image',98,NULL,NULL,'2026-09-24 01:06:58','2026-09-24 01:06:58'),
(22,'1790752184722-572387672.jpg','ç¦ç½æè¥ä¸æ§ç§.jpg','image/jpeg',316978,'http://127.0.0.1:3000/uploads/1790752184722-572387672.jpg','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790752184722-572387672.jpg','image',37,NULL,NULL,'2026-09-29 23:09:44','2026-09-29 23:09:44'),
(23,'1790752195007-941754348.jpg','111.jpg','image/jpeg',154652,'http://127.0.0.1:3000/uploads/1790752195007-941754348.jpg','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790752195007-941754348.jpg','image',37,NULL,NULL,'2026-09-29 23:09:55','2026-09-29 23:09:55'),
(24,'1790757672326-74034076.png','hero.png','image/png',13057,'http://127.0.0.1:3000/uploads/1790757672326-74034076.png','D:\\111\\aba-aba\\practice\\shop-admin-server\\uploads\\1790757672326-74034076.png','image',68,NULL,NULL,'2026-09-30 00:41:12','2026-09-30 00:41:12');

DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `email` varchar(100) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `avatar` varchar(255) DEFAULT NULL,
  `bio` text,
  `isActive` tinyint(4) NOT NULL DEFAULT '1',
  `role` varchar(20) NOT NULL DEFAULT 'user',
  `points` int(11) NOT NULL DEFAULT '0',
  `merchantId` int(11) DEFAULT NULL,
  `lastLoginAt` datetime DEFAULT NULL,
  `openid` varchar(255) DEFAULT NULL,
  `unionid` varchar(255) DEFAULT NULL,
  `sessionKey` varchar(50) DEFAULT NULL,
  `nickname` varchar(100) DEFAULT NULL,
  `gender` varchar(10) DEFAULT NULL,
  `country` varchar(100) DEFAULT NULL,
  `province` varchar(100) DEFAULT NULL,
  `city` varchar(100) DEFAULT NULL,
  `isSubscribed` tinyint(4) NOT NULL DEFAULT '1',
  `subscribeAt` datetime DEFAULT NULL,
  `unsubscribeAt` datetime DEFAULT NULL,
  `createdAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updatedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  `resetCode` varchar(20) DEFAULT NULL,
  `resetCodeExpiresAt` datetime DEFAULT NULL,
  `birthday` date DEFAULT NULL,
  `merchantCode` varchar(32) DEFAULT NULL,
  `permissions` json DEFAULT NULL,
  `banReason` varchar(255) DEFAULT NULL,
  `bannedAt` datetime DEFAULT NULL,
  `bannedBy` int(11) DEFAULT NULL,
  `address` varchar(255) DEFAULT NULL,
  `realName` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `IDX_fe0bb3f6520ee0469504521e71` (`username`),
  UNIQUE KEY `IDX_97672ac88f789774dd47f7c8be` (`email`),
  UNIQUE KEY `IDX_9c98f005249412c8333a3b2c59` (`openid`),
  UNIQUE KEY `IDX_69b681c3b2de828aa15fa9cc54` (`unionid`),
  UNIQUE KEY `IDX_ee51f9c7db82887f3ffc4cd1c3` (`merchantCode`)
) ENGINE=InnoDB AUTO_INCREMENT=66 DEFAULT CHARSET=utf8mb4;

INSERT INTO `users` (`id`,`username`,`password`,`email`,`phone`,`avatar`,`bio`,`isActive`,`role`,`points`,`merchantId`,`lastLoginAt`,`openid`,`unionid`,`sessionKey`,`nickname`,`gender`,`country`,`province`,`city`,`isSubscribed`,`subscribeAt`,`unsubscribeAt`,`createdAt`,`updatedAt`,`resetCode`,`resetCodeExpiresAt`,`birthday`,`merchantCode`,`permissions`,`banReason`,`bannedAt`,`bannedBy`,`address`,`realName`) VALUES
(1,'123123','$2b$10$OUgWh5Fza.Jq.Y9tvPQ1feqrn6ac1ksNoh28SoaACYKOCsaQfzyf6','2926839591@qq.com','15888283664','http://127.0.0.1:3000/uploads/1790037899132-952097703.jpg',NULL,1,'user',0,NULL,'2026-10-10 09:20:16',NULL,NULL,NULL,NULL,'male',NULL,NULL,NULL,1,NULL,NULL,'2026-09-20 17:55:22','2026-10-10 09:20:15',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(10,'123456','$2b$10$msnp56wXuMwi1eAyoUq4ju27fynus1r9bQIYLN72wgst82cgYF8S6',NULL,'15888283665',NULL,NULL,1,'user',0,NULL,NULL,NULL,NULL,NULL,NULL,'male',NULL,NULL,NULL,1,NULL,NULL,'2026-09-20 22:31:26','2026-09-21 21:26:20',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(31,'1234we4444','$2b$10$wJcekJaZIrw34glt3xMZ.uwVto4sXhC/ZoKaypdSKjqMLQAj3w2nW','chenshanhao050908@gmail.coma','15888283665',NULL,NULL,1,'admin',0,NULL,'2026-10-03 04:58:34',NULL,NULL,NULL,'解初雪',NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-09-21 00:18:06','2026-10-03 04:58:33',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(32,'1234567890','$2b$10$Os5gdmqprfsMh9iGRkJxcec37LD8EmKarF/sVLZiVK0cKB3CW/Cja',NULL,'15888283665',NULL,NULL,1,'merchant',0,NULL,'2026-10-08 07:43:05',NULL,NULL,NULL,'魅族旗舰店',NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-09-21 00:25:03','2026-10-08 08:27:30',NULL,NULL,NULL,'H3DRTHYU',NULL,NULL,NULL,NULL,NULL,NULL),
(37,'12345we55555','$2b$10$IU4FBltpjiW47NkKnjQ29umJJqrudrqvsHZAAuuZVXmRBHHVsl1yi','chenshanhao050908@gmail.com','15888283665','http://127.0.0.1:3000/uploads/1790058517394-136851387.jpg',NULL,1,'user',0,NULL,'2026-10-08 08:28:17',NULL,NULL,NULL,'解初雪',NULL,NULL,'浙江省','嘉兴市',1,NULL,NULL,'2026-09-21 16:45:29','2026-10-08 08:28:16',NULL,NULL,'2026-09-27 16:00:00',NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(54,'12345678901','$2b$10$qNerWwX9aZDvqKcqdP9KYuW8PZ9EKIWXdKZ1VoH4KFEcFOMVQqih.',NULL,'15888283665',NULL,NULL,1,'merchant',0,NULL,'2026-09-21 21:37:33',NULL,NULL,NULL,'联想旗舰店',NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-09-21 21:37:19','2026-10-08 08:27:41',NULL,NULL,NULL,'J7G2XVG9',NULL,NULL,NULL,NULL,NULL,NULL),
(59,'1211','$2b$10$pvIQbyyk38xbkWPyAnXQ2.YldYTX07kCSDZklt28wE6/D9ESPZbMK',NULL,'15888283665',NULL,NULL,1,'merchant',0,32,'2026-10-09 02:10:44',NULL,NULL,NULL,'测试01',NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-09 02:10:39','2026-10-09 02:13:20',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(60,'13845806939','$2b$10$IXtZly4CQ1ncDk3yYJjbAeQQPODXQUE1oYTrzB1WdP2cZ1MeivU5S',NULL,'13845806939',NULL,NULL,1,'user',0,NULL,'2026-10-10 06:26:42',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-10 06:26:41','2026-10-10 06:26:41',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(62,'testbuyer_5596','$2b$10$vGSSb9EQFqpH870ZAbNI/Ohty.O92CnmbYkj0nl5GrZW6zWu.L4xy',NULL,'13800005596',NULL,NULL,1,'user',0,NULL,'2026-10-10 07:43:03',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-10 07:37:13','2026-10-10 07:43:02',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(63,'sim_29808','$2b$10$JcVk/ZT0Idt4toRIfVTgL.SvwBd5eLXq4ofgVVrVre6DWxNdxxyGC',NULL,'13852051334',NULL,NULL,1,'user',0,NULL,'2026-10-10 07:56:02',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-10 07:56:01','2026-10-10 07:56:02',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(64,'buy_89007','$2b$10$uhKmxzygjaxfSD2WeYuP4ey7fvl/4NVDanT8qPs4mTES4uLObc/vS',NULL,'13836938800',NULL,NULL,1,'user',0,NULL,'2026-10-10 08:36:50',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-10 08:06:07','2026-10-10 08:36:49',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
(65,'mob_click_1012','$2b$10$HytVvYq8tN.hOUc9xhskbuRswbahZnsWes0POU.r3Qd6fVfqPA4z.',NULL,'13900001212',NULL,NULL,1,'user',0,NULL,'2026-10-12 00:40:31',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,NULL,'2026-10-12 00:34:48','2026-10-12 00:40:30',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);

SET FOREIGN_KEY_CHECKS=1;
